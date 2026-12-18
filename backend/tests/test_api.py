import hashlib
import hmac
import json


def test_health_and_auth_placeholder(client, student_headers):
    assert client.get("/health").json()["status"] == "ok"
    assert client.get("/api/v1/auth/me").status_code == 401
    response = client.get("/api/v1/auth/me", headers=student_headers)
    assert response.status_code == 200
    assert response.json()["stage"] == "secondary"


def test_student_segment_isolation(client, student_headers):
    response = client.get("/api/v1/opportunities", headers=student_headers)
    assert response.status_code == 200
    ids = {item["id"] for item in response.json()}
    assert "opp-secondary-ai" in ids
    assert "opp-university-hidden" not in ids
    hidden = client.get("/api/v1/opportunities/opp-university-hidden", headers=student_headers)
    assert hidden.status_code == 404


def test_locked_profile_and_free_interests(client, student_headers):
    locked = client.patch(
        "/api/v1/profile",
        headers=student_headers,
        json={"grade": "grade_2"},
    )
    assert locked.status_code == 422
    assert locked.json()["detail"]["code"] == "locked_profile_fields"

    updated = client.patch(
        "/api/v1/profile",
        headers=student_headers,
        json={"interests": ["robotics", "languages"]},
    )
    assert updated.status_code == 200
    assert updated.json()["interests"] == ["robotics", "languages"]


def test_stage_change_request_does_not_change_profile(client, student_headers):
    headers = {"X-Dev-User": "stage-request-student"}
    created = client.post(
        "/api/v1/stage-change-requests",
        headers=headers,
        json={
            "requested_stage": "secondary",
            "requested_grade": "grade_2",
            "requested_education_system": "general",
            "reason": "انتقلت للصف التالي",
        },
    )
    assert created.status_code == 201
    assert created.json()["status"] == "pending"
    me = client.get("/api/v1/auth/me", headers=headers)
    assert me.json()["grade"] == "grade_1"


def test_ai_tool_confirmation_and_execution(client, student_headers):
    confirmation = client.post(
        "/api/v1/ai/tools/save_opportunity/execute",
        headers=student_headers,
        json={"arguments": {"opportunity_id": "opp-secondary-ai"}, "confirmed": False},
    )
    assert confirmation.json()["status"] == "confirmation_required"

    executed = client.post(
        "/api/v1/ai/tools/save_opportunity/execute",
        headers=student_headers,
        json={"arguments": {"opportunity_id": "opp-secondary-ai"}, "confirmed": True},
    )
    assert executed.json()["status"] == "completed"
    assert executed.json()["result"]["saved"] is True


def test_ai_chat_is_grounded_in_visible_segment(client, student_headers):
    response = client.post(
        "/api/v1/ai/chat",
        headers=student_headers,
        json={"message": "إيه الفرص المناسبة ليا؟"},
    )
    assert response.status_code == 200
    body = response.json()
    assert "opp-university-hidden" not in body["visible_opportunity_ids"]
    assert "جامعية" not in body["answer"]
    # Gemini is not configured in tests (and not yet in production):
    # the fallback must say so plainly, in text and structured fields,
    # and still quote the visible opportunity's title/deadline/link.
    assert body["provider"] == "deterministic-fallback"
    assert body["ai_configured"] is False
    assert body["ai_enabled"] is False
    assert body["ai_status"] == "not_configured"
    assert body["fallback_used"] is True
    assert body["unavailable_reason"] == "not_configured"
    assert "غير مفعّل" in body["notice"]
    assert "غير مفعّل" in body["answer"]
    assert "تدريب أساسيات الذكاء الاصطناعي" in body["answer"]
    assert "آخر موعد" in body["answer"]
    assert "https://example.test/apply" in body["answer"]
    assert body["referenced_opportunity_ids"] == ["opp-secondary-ai"]
    referenced = body["referenced_opportunities"][0]
    assert referenced["deadline"]
    assert referenced["application_url"] == "https://example.test/apply"


def test_ai_fallback_never_leaks_other_segments_or_invents():
    from datetime import date, timedelta

    from app.domain.models import Opportunity, Profile, Stage
    from app.services.assistant import deterministic_fallback_answer

    profile = Profile(
        id="student-1", stage=Stage.secondary, grade="grade_1",
        education_system="general", onboarding_completed=True,
    )
    deadline = date.today() + timedelta(days=10)
    visible = Opportunity(
        id="visible-1", title="مسابقة برمجة للثانوي", provider="جهة رسمية",
        description="مسابقة برمجة", category="competition",
        stage=Stage.secondary, grades=["grade_1"],
        education_systems=["general"], deadline=deadline,
        application_url="https://example.test/apply-visible",
        source_url="https://example.test/source-visible",
    )
    hidden = Opportunity(
        id="hidden-1", title="منحة جامعية سرية", provider="جهة أخرى",
        description="للجامعات فقط", category="scholarship",
        stage=Stage.university, grades=["year_1"], deadline=deadline,
        application_url="https://example.test/apply-hidden",
        source_url="https://example.test/source-hidden",
    )
    wrong_grade = Opportunity(
        **{**visible.model_dump(), "id": "hidden-2",
           "title": "فرصة صف تاني", "grades": ["grade_2"]}
    )
    result = deterministic_fallback_answer(
        profile=profile, visible=[visible, hidden, wrong_grade],
        message="إيه فرص البرمجة؟",
    )
    assert "مسابقة برمجة للثانوي" in result["answer"]
    assert deadline.isoformat() in result["answer"]
    assert "apply-visible" in result["answer"]
    assert "جامعية سرية" not in result["answer"]
    assert "apply-hidden" not in result["answer"]
    assert "فرصة صف تاني" not in result["answer"]
    assert [item.id for item in result["isolated"]] == ["visible-1"]

    empty = deterministic_fallback_answer(
        profile=profile, visible=[hidden], message="إيه الفرص؟"
    )
    assert empty["referenced"] == []
    assert "مفيش فرص منشورة مطابقة" in empty["answer"]
    assert "جامعية سرية" not in empty["answer"]
    assert empty["ai_status"] == "not_configured"


def test_conversation_and_handoff(client, student_headers):
    created = client.post(
        "/api/v1/conversations",
        headers=student_headers,
        json={"channel": "web", "subject": "مساعدة"},
    )
    assert created.status_code == 201
    conversation_id = created.json()["id"]
    message = client.post(
        f"/api/v1/conversations/{conversation_id}/messages",
        headers=student_headers,
        json={"body": "محتاج مساعدة في اختيار فرصة"},
    )
    assert message.status_code == 201
    handoff = client.post(
        f"/api/v1/conversations/{conversation_id}/handoff",
        headers=student_headers,
    )
    assert handoff.json()["status"] == "waiting_for_human"


def test_whatsapp_verification_signature_and_idempotency(client):
    verified = client.get(
        "/webhooks/whatsapp",
        params={
            "hub.mode": "subscribe",
            "hub.verify_token": "test-verify-token",
            "hub.challenge": "challenge-123",
        },
    )
    assert verified.status_code == 200
    assert verified.text == "challenge-123"

    payload = {
        "entry": [
            {
                "changes": [
                    {
                        "value": {
                            "messages": [
                                {"id": "wamid.test-1", "from": "201000000000", "type": "text"}
                            ]
                        }
                    }
                ]
            }
        ]
    }
    body = json.dumps(payload).encode()
    signature = "sha256=" + hmac.new(b"test-app-secret", body, hashlib.sha256).hexdigest()
    headers = {"Content-Type": "application/json", "X-Hub-Signature-256": signature}

    first = client.post("/webhooks/whatsapp", content=body, headers=headers)
    second = client.post("/webhooks/whatsapp", content=body, headers=headers)
    assert first.json()["accepted"] == ["wamid.test-1"]
    assert second.json()["duplicates"] == ["wamid.test-1"]

    invalid = client.post(
        "/webhooks/whatsapp",
        content=body,
        headers={"Content-Type": "application/json", "X-Hub-Signature-256": "sha256=bad"},
    )
    assert invalid.status_code == 401


def test_admin_audit_requires_admin(client, student_headers, admin_headers):
    assert client.get("/api/v1/admin/audit-logs", headers=student_headers).status_code == 403
    assert client.get("/api/v1/admin/audit-logs", headers=admin_headers).status_code == 200
