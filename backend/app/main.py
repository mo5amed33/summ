import hashlib
from datetime import datetime, timedelta, timezone
from typing import Any
from uuid import uuid4

from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request, Response, status
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import Settings, get_settings
from app.core.security import current_profile, require_admin
from app.domain.models import (
    ChatRequest,
    ConversationCreate,
    MessageCreate,
    Opportunity,
    OpportunityCreate,
    Profile,
    ProfilePatch,
    Role,
    StageChangeRequestCreate,
    ToolExecute,
    now,
)
from app.services.gemini import generate_grounded_answer
from app.services.repository import repository
from app.services.whatsapp import extract_message_ids, valid_signature

app = FastAPI(
    title="SUMM API",
    version="0.1.0",
    description="Production foundation for Egyptian student opportunities, AI tools, and WhatsApp.",
)
settings = get_settings()
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health() -> dict[str, Any]:
    return {"status": "ok", "service": "summ-api", "time": now().isoformat()}


@app.get("/ready")
def ready(current_settings: Settings = Depends(get_settings)) -> dict[str, Any]:
    return {
        "status": "ready",
        "environment": current_settings.environment,
        "integrations_configured": current_settings.integrations,
        "persistence": "in-memory-local-adapter",
    }


@app.get("/api/v1/auth/me", response_model=Profile)
def me(profile: Profile = Depends(current_profile)) -> Profile:
    return profile


@app.patch("/api/v1/profile", response_model=Profile)
def patch_profile(payload: ProfilePatch, profile: Profile = Depends(current_profile)) -> Profile:
    locked = {
        "stage": payload.stage,
        "grade": payload.grade,
        "education_system": payload.education_system,
        "track": payload.track,
    }
    attempted = [key for key, value in locked.items() if value is not None]
    if attempted:
        raise HTTPException(
            status_code=422,
            detail={
                "code": "locked_profile_fields",
                "fields": attempted,
                "message": "Stage, grade, education system, and track require an approved stage-change request.",
            },
        )
    for key, value in payload.model_dump(exclude_none=True).items():
        setattr(profile, key, value)
    repository.audit(profile.id, "profile.updated", f"profile:{profile.id}", {"fields": list(payload.model_dump(exclude_none=True))})
    return profile


@app.post("/api/v1/stage-change-requests", status_code=status.HTTP_201_CREATED)
def create_stage_change_request(
    payload: StageChangeRequestCreate,
    profile: Profile = Depends(current_profile),
) -> dict[str, Any]:
    if any(item["user_id"] == profile.id and item["status"] == "pending" for item in repository.stage_change_requests):
        raise HTTPException(status_code=409, detail="A pending stage-change request already exists")
    item = {
        "id": str(uuid4()),
        "user_id": profile.id,
        "current": {
            "stage": profile.stage.value,
            "grade": profile.grade,
            "education_system": profile.education_system,
            "track": profile.track,
        },
        "requested": payload.model_dump(mode="json"),
        "status": "pending",
        "created_at": now().isoformat(),
    }
    repository.stage_change_requests.append(item)
    repository.audit(profile.id, "stage_change.requested", f"stage_change_request:{item['id']}")
    return item


@app.get("/api/v1/opportunities", response_model=list[Opportunity])
def list_opportunities(
    query: str | None = None,
    category: str | None = None,
    profile: Profile = Depends(current_profile),
) -> list[Opportunity]:
    items = repository.visible_opportunities(profile)
    if category:
        items = [item for item in items if item.category == category]
    if query:
        needle = query.casefold()
        items = [
            item
            for item in items
            if needle in item.title.casefold() or needle in item.description.casefold()
        ]
    return items


@app.get("/api/v1/opportunities/{opportunity_id}", response_model=Opportunity)
def get_opportunity(opportunity_id: str, profile: Profile = Depends(current_profile)) -> Opportunity:
    for item in repository.visible_opportunities(profile):
        if item.id == opportunity_id:
            return item
    # Do not reveal whether an opportunity exists outside the student's segment.
    raise HTTPException(status_code=404, detail="Opportunity not found")


@app.post("/api/v1/opportunities", response_model=Opportunity, status_code=status.HTTP_201_CREATED)
def create_opportunity(
    payload: OpportunityCreate,
    profile: Profile = Depends(current_profile),
) -> Opportunity:
    if profile.role not in {Role.admin, Role.provider}:
        raise HTTPException(status_code=403, detail="Provider or admin role required")
    item = Opportunity(
        **payload.model_dump(),
        organization_id=profile.organization_id or "org_summ",
        status="pending_review" if profile.role == Role.provider else "published",
    )
    repository.opportunities[item.id] = item
    repository.audit(profile.id, "opportunity.created", f"opportunity:{item.id}")
    return item


@app.post("/api/v1/conversations", status_code=status.HTTP_201_CREATED)
def create_conversation(
    payload: ConversationCreate,
    profile: Profile = Depends(current_profile),
) -> dict[str, Any]:
    item = {
        "id": str(uuid4()),
        "user_id": profile.id,
        "organization_id": profile.organization_id,
        "channel": payload.channel,
        "subject": payload.subject,
        "status": "open",
        "assigned_to": None,
        "created_at": now().isoformat(),
    }
    repository.conversations[item["id"]] = item
    return item


@app.get("/api/v1/conversations")
def list_conversations(profile: Profile = Depends(current_profile)) -> list[dict[str, Any]]:
    if profile.role in {Role.admin, Role.support}:
        return list(repository.conversations.values())
    return [item for item in repository.conversations.values() if item["user_id"] == profile.id]


def owned_conversation(conversation_id: str, profile: Profile) -> dict[str, Any]:
    item = repository.conversations.get(conversation_id)
    if not item or (profile.role not in {Role.admin, Role.support} and item["user_id"] != profile.id):
        raise HTTPException(status_code=404, detail="Conversation not found")
    return item


@app.post("/api/v1/conversations/{conversation_id}/messages", status_code=status.HTTP_201_CREATED)
def create_message(
    conversation_id: str,
    payload: MessageCreate,
    profile: Profile = Depends(current_profile),
) -> dict[str, Any]:
    conversation = owned_conversation(conversation_id, profile)
    item = {
        "id": str(uuid4()),
        "conversation_id": conversation_id,
        "sender_id": profile.id,
        "direction": "outbound" if profile.role in {Role.admin, Role.support} else "inbound",
        "channel": conversation["channel"],
        "body": payload.body,
        "status": "stored",
        "created_at": now().isoformat(),
    }
    repository.messages.append(item)
    return item


@app.post("/api/v1/conversations/{conversation_id}/handoff")
def handoff_conversation(
    conversation_id: str,
    profile: Profile = Depends(current_profile),
) -> dict[str, Any]:
    conversation = owned_conversation(conversation_id, profile)
    conversation["status"] = "waiting_for_human"
    repository.audit(profile.id, "conversation.handoff", f"conversation:{conversation_id}")
    return conversation


TOOLS = [
    {"name": "search_opportunities", "description": "Search only opportunities visible to this student.", "mutating": False},
    {"name": "save_opportunity", "description": "Save a visible opportunity.", "mutating": True},
    {"name": "create_reminder", "description": "Create a deadline reminder.", "mutating": True},
    {"name": "update_application_status", "description": "Update saved application status.", "mutating": True},
    {"name": "update_interests", "description": "Replace freely editable interests.", "mutating": True},
    {"name": "draft_stage_change_request", "description": "Create a pending stage-change request; never changes locked data directly.", "mutating": True},
]


@app.get("/api/v1/ai/tools")
def list_tools(profile: Profile = Depends(current_profile)) -> list[dict[str, Any]]:
    return TOOLS


@app.post("/api/v1/ai/tools/{tool_name}/execute")
def execute_tool(
    tool_name: str,
    payload: ToolExecute,
    profile: Profile = Depends(current_profile),
) -> dict[str, Any]:
    definition = next((tool for tool in TOOLS if tool["name"] == tool_name), None)
    if not definition:
        raise HTTPException(status_code=404, detail="Tool not found")
    if definition["mutating"] and not payload.confirmed:
        return {
            "status": "confirmation_required",
            "tool": tool_name,
            "arguments": payload.arguments,
            "message": "Confirm before SUMM performs this action.",
        }

    args = payload.arguments
    if tool_name == "search_opportunities":
        items = list_opportunities(query=args.get("query"), category=args.get("category"), profile=profile)
        result: Any = [item.model_dump(mode="json") for item in items]
    elif tool_name == "save_opportunity":
        opportunity = get_opportunity(str(args.get("opportunity_id", "")), profile)
        repository.saved.add((profile.id, opportunity.id))
        result = {"saved": True, "opportunity_id": opportunity.id}
    elif tool_name == "create_reminder":
        opportunity = get_opportunity(str(args.get("opportunity_id", "")), profile)
        days = int(args.get("days_before", profile.reminder_days_before))
        remind_at = datetime.combine(opportunity.deadline, datetime.min.time(), tzinfo=timezone.utc) - timedelta(days=days)
        reminder = {
            "id": str(uuid4()),
            "user_id": profile.id,
            "opportunity_id": opportunity.id,
            "remind_at": remind_at.isoformat(),
            "channel": profile.notification_channel,
            "status": "scheduled",
        }
        repository.reminders.append(reminder)
        result = reminder
    elif tool_name == "update_application_status":
        opportunity = get_opportunity(str(args.get("opportunity_id", "")), profile)
        status_value = str(args.get("status", "not_started"))
        if status_value not in {"not_started", "applied", "accepted", "rejected"}:
            raise HTTPException(status_code=422, detail="Invalid application status")
        repository.applications[(profile.id, opportunity.id)] = status_value
        result = {"opportunity_id": opportunity.id, "status": status_value}
    elif tool_name == "update_interests":
        interests = args.get("interests")
        if not isinstance(interests, list) or not all(isinstance(item, str) for item in interests):
            raise HTTPException(status_code=422, detail="interests must be a list of strings")
        profile.interests = interests
        result = {"interests": profile.interests}
    elif tool_name == "draft_stage_change_request":
        result = create_stage_change_request(StageChangeRequestCreate(**args), profile)
    else:  # pragma: no cover - guarded by TOOLS
        raise HTTPException(status_code=404, detail="Tool not found")

    repository.usage(profile.id, f"ai_tool:{tool_name}")
    repository.audit(profile.id, f"ai_tool.{tool_name}", f"user:{profile.id}")
    return {"status": "completed", "tool": tool_name, "result": result}


@app.post("/api/v1/ai/chat")
async def ai_chat(
    payload: ChatRequest,
    profile: Profile = Depends(current_profile),
    current_settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    visible = repository.visible_opportunities(profile)
    context = "\n".join(
        f"- {item.title} | {item.category} | deadline {item.deadline.isoformat()} | {item.description}"
        for item in visible[:10]
    ) or "No matching opportunities are currently visible."
    prompt = f"""
You are Bousala, SUMM's Arabic assistant for Egyptian students.
Use only the visible opportunities below. Do not mention other stages, grades, or sections.
If the answer is not in the context, say you do not know and offer human support.
Student interests: {', '.join(profile.interests) or 'not set'}
Governorate: {profile.governorate or 'not set'}
Visible opportunities:
{context}
Student message: {payload.message}
""".strip()
    answer = None
    provider = "deterministic-local"
    try:
        answer = await generate_grounded_answer(current_settings, prompt)
        if answer:
            provider = "gemini"
    except Exception:
        answer = None
    if not answer:
        if visible:
            titles = "، ".join(item.title for item in visible[:3])
            answer = f"حسب بياناتك واهتماماتك، الفرص الظاهرة لك حاليًا تشمل: {titles}. افتح الفرصة لمراجعة المصدر والموعد النهائي قبل التقديم."
        else:
            answer = "مش لاقي فرصة مطابقة لبياناتك الحالية. أقدر أحوّلك للدعم أو نفعّل تنبيه عند ظهور فرصة مناسبة."
    repository.usage(profile.id, "ai_chat")
    repository.audit(profile.id, "ai_chat.completed", f"user:{profile.id}", {"provider": provider})
    return {"answer": answer, "provider": provider, "visible_opportunity_ids": [item.id for item in visible]}


@app.get("/api/v1/admin/audit-logs")
def audit_logs(profile: Profile = Depends(require_admin)) -> list[dict[str, Any]]:
    return repository.audit_logs[-200:]


@app.get("/api/v1/admin/usage")
def usage(profile: Profile = Depends(require_admin)) -> dict[str, Any]:
    totals: dict[str, int] = {}
    for record in repository.usage_records:
        totals[record["kind"]] = totals.get(record["kind"], 0) + int(record["quantity"])
    return {"totals": totals, "records": repository.usage_records[-200:]}


@app.get("/webhooks/whatsapp")
def verify_whatsapp(
    hub_mode: str | None = Query(default=None, alias="hub.mode"),
    hub_verify_token: str | None = Query(default=None, alias="hub.verify_token"),
    hub_challenge: str | None = Query(default=None, alias="hub.challenge"),
    current_settings: Settings = Depends(get_settings),
) -> Response:
    if (
        hub_mode == "subscribe"
        and current_settings.whatsapp_verify_token
        and hub_verify_token == current_settings.whatsapp_verify_token
        and hub_challenge
    ):
        return Response(content=hub_challenge, media_type="text/plain")
    raise HTTPException(status_code=403, detail="Webhook verification failed")


@app.post("/webhooks/whatsapp")
async def whatsapp_webhook(
    request: Request,
    x_hub_signature_256: str | None = Header(default=None),
    current_settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    body = await request.body()
    if not valid_signature(current_settings.whatsapp_app_secret, body, x_hub_signature_256):
        raise HTTPException(status_code=401, detail="Invalid WhatsApp signature")
    payload = await request.json()
    ids = extract_message_ids(payload)
    if not ids:
        ids = [f"event:{hashlib.sha256(body).hexdigest()}"]
    accepted: list[str] = []
    duplicates: list[str] = []
    for event_id in ids:
        if event_id in repository.webhook_events:
            duplicates.append(event_id)
        else:
            repository.webhook_events.add(event_id)
            accepted.append(event_id)
    if accepted:
        repository.audit("whatsapp-webhook", "whatsapp.webhook_received", "whatsapp", {"event_count": len(accepted)})
    return {"status": "ok", "accepted": accepted, "duplicates": duplicates}
