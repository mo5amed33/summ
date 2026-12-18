import asyncio
import base64
import json
import logging
from datetime import date, timedelta
from types import SimpleNamespace

import httpx
import jwt
import pytest

from app.core.config import Settings
from app.core.security import verify_supabase_token
from app.domain.models import Opportunity, Profile, Role, Stage, StageChangeRequestCreate
from app.services.gemini import generate_grounded_answer
from app.services.repository import SupabaseRepository, build_repository


def make_settings(monkeypatch, **values):
    for key in [
        "ENVIRONMENT", "REPOSITORY_BACKEND", "ALLOW_DEV_AUTH", "CORS_ORIGINS",
        "SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY",
        "SUPABASE_SECRET_KEY", "SUPABASE_JWT_SECRET", "SUPABASE_JWKS_URL",
        "SUPABASE_JWT_ISSUER", "GEMINI_API_KEY", "GEMINI_MODEL",
    ]:
        monkeypatch.delenv(key, raising=False)
    for key, value in values.items():
        monkeypatch.setenv(key, value)
    return Settings()


def test_production_fails_closed_without_supabase_repository_config(monkeypatch):
    settings = make_settings(
        monkeypatch,
        ENVIRONMENT="production",
        ALLOW_DEV_AUTH="false",
        CORS_ORIGINS="https://summ-rose.vercel.app",
    )
    assert settings.repository_backend == "supabase"
    with pytest.raises(RuntimeError, match="SUPABASE_URL"):
        build_repository(settings)


def test_production_rejects_memory_and_dev_auth(monkeypatch):
    settings = make_settings(
        monkeypatch,
        ENVIRONMENT="production",
        REPOSITORY_BACKEND="memory",
        ALLOW_DEV_AUTH="true",
        CORS_ORIGINS="https://summ-rose.vercel.app",
        SUPABASE_URL="https://example.supabase.co",
    )
    errors = settings.configuration_errors()
    assert any("ALLOW_DEV_AUTH" in error for error in errors)
    assert any("REPOSITORY_BACKEND" in error for error in errors)


def test_supabase_repository_isolation_query_and_recheck(monkeypatch):
    requests = []
    deadline = (date.today() + timedelta(days=7)).isoformat()
    rows = [
        {
            "id": "11111111-1111-4111-8111-111111111111", "organization_id": None,
            "title": "Visible", "provider": "Provider", "description": "Visible row",
            "category": "training", "stage": "secondary", "grades": ["secondary_1"],
            "education_systems": [], "tracks": [], "governorates": [],
            "deadline": deadline, "application_url": "https://example.test/apply",
            "source_url": "https://example.test/source", "verified": True,
            "verification_confidence": 95, "last_verified_at": None,
            "status": "published", "created_by": None, "created_at": "2026-12-18T00:00:00Z",
        },
        {
            "id": "22222222-2222-4222-8222-222222222222", "organization_id": None,
            "title": "Wrong track", "provider": "Provider", "description": "Must be rechecked out",
            "category": "training", "stage": "secondary", "grades": ["secondary_1"],
            "education_systems": [], "tracks": ["general_literary"], "governorates": [],
            "deadline": deadline, "application_url": "https://example.test/apply",
            "source_url": "https://example.test/source", "verified": True,
            "verification_confidence": 95, "last_verified_at": None,
            "status": "published", "created_by": None, "created_at": "2026-12-18T00:00:00Z",
        },
    ]

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        assert request.headers["apikey"] == "test-server-key"
        return httpx.Response(200, json=rows)

    settings = make_settings(
        monkeypatch,
        ENVIRONMENT="production", REPOSITORY_BACKEND="supabase", ALLOW_DEV_AUTH="false",
        CORS_ORIGINS="https://summ-rose.vercel.app",
        SUPABASE_URL="https://example.supabase.co",
        SUPABASE_SERVICE_ROLE_KEY="test-server-key",
    )
    repository = SupabaseRepository(settings, transport=httpx.MockTransport(handler))
    # Regression: an admin who also has a student profile must not bypass
    # exact segment isolation in student-facing opportunity/Bousala views.
    profile = Profile(
        id="33333333-3333-4333-8333-333333333333", role=Role.admin,
        stage=Stage.secondary, grade="secondary_1", education_system="general",
        track="general_science", onboarding_completed=True,
    )
    visible = repository.visible_opportunities(profile)
    assert [item.title for item in visible] == ["Visible"]
    query = dict(requests[0].url.params)
    assert query["status"] == "eq.published"
    assert query["stage"] == "eq.secondary"
    assert query["grades"] == "cs.{secondary_1}"
    assert "education_systems" in query["or"]


def test_supabase_repository_maps_tools_stage_change_audit_usage_and_webhook(monkeypatch):
    calls = []

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode() or "null") if request.content else None
        calls.append((request.method, request.url.path, dict(request.url.params), body, request.headers.get("prefer")))
        table = request.url.path.rsplit("/", 1)[-1]
        if table == "stage_change_requests" and request.method == "POST":
            return httpx.Response(201, json=[{
                "id": "44444444-4444-4444-8444-444444444444",
                "user_id": body["user_id"], "current_stage": body["current_stage"],
                "current_grade": body["current_grade"],
                "current_education_system": body["current_education_system"],
                "current_track": body["current_track"],
                "requested_stage": body["requested_stage"], "requested_grade": body["requested_grade"],
                "requested_education_system": body["requested_education_system"],
                "requested_track": body["requested_track"], "reason": body["reason"],
                "status": "pending", "created_at": "2026-12-18T00:00:00Z",
            }])
        if table == "reminders" and request.method == "POST":
            return httpx.Response(201, json=[{
                "id": "55555555-5555-4555-8555-555555555555", **body,
                "created_at": "2026-12-18T00:00:00Z",
            }])
        if table == "webhook_events":
            # First call inserts; second simulates ignore-duplicates.
            count = sum(1 for call in calls if call[1].endswith("/webhook_events"))
            return httpx.Response(201, json=[body] if count == 1 else [])
        if table == "usage_records" and request.method == "GET":
            return httpx.Response(200, json=[{"kind": "ai_chat", "quantity": 2}])
        return httpx.Response(201, json=[])

    settings = make_settings(
        monkeypatch,
        ENVIRONMENT="production", REPOSITORY_BACKEND="supabase", ALLOW_DEV_AUTH="false",
        CORS_ORIGINS="https://summ-rose.vercel.app",
        SUPABASE_URL="https://example.supabase.co",
        SUPABASE_SECRET_KEY="test-server-key",
    )
    repository = SupabaseRepository(settings, transport=httpx.MockTransport(handler))
    profile = Profile(
        id="33333333-3333-4333-8333-333333333333", role=Role.student,
        stage=Stage.secondary, grade="secondary_1", education_system="general",
        track="general_science", onboarding_completed=True,
    )
    opportunity = Opportunity(
        id="11111111-1111-4111-8111-111111111111", title="Visible", provider="Provider",
        description="Visible", category="training", stage=Stage.secondary,
        grades=["secondary_1"], deadline=date.today() + timedelta(days=7),
        application_url="https://example.test/apply", source_url="https://example.test/source",
    )
    repository.save_opportunity(profile.id, opportunity.id)
    reminder = repository.create_reminder(profile, opportunity, 1)
    assert reminder["status"] == "scheduled"
    repository.update_application_status(profile.id, opportunity.id, "applied")
    request = repository.create_stage_change_request(profile, StageChangeRequestCreate(
        requested_stage=Stage.secondary, requested_grade="secondary_2",
        requested_education_system="general", reason="next year",
    ))
    assert request["status"] == "pending"
    repository.record_ai_session(profile, None, "gemini-2.5-flash")
    repository.usage(profile.id, "ai_chat", metadata={"provider": "gemini"})
    repository.audit(profile.id, "ai_chat.completed", f"user:{profile.id}")
    assert repository.usage_count_today(profile.id, "ai_chat") == 2
    assert repository.record_webhook_event("whatsapp", "wamid.1", "hash") is True
    assert repository.record_webhook_event("whatsapp", "wamid.1", "hash") is False

    tables = [call[1].rsplit("/", 1)[-1] for call in calls]
    assert tables == [
        "saved_opportunities", "reminders", "applications", "stage_change_requests",
        "ai_sessions", "usage_records", "audit_logs", "usage_records",
        "webhook_events", "webhook_events",
    ]


def test_hs256_supabase_token_verification(monkeypatch):
    settings = make_settings(
        monkeypatch,
        SUPABASE_URL="https://example.supabase.co",
        SUPABASE_JWT_SECRET="test-jwt-secret",
    )
    token = jwt.encode(
        {
            "sub": "33333333-3333-4333-8333-333333333333",
            "email": "student@example.test", "aud": "authenticated",
            "iss": "https://example.supabase.co/auth/v1",
        },
        "test-jwt-secret", algorithm="HS256",
    )
    claims = verify_supabase_token(token, settings)
    assert claims["sub"].startswith("33333333")


def test_asymmetric_supabase_token_uses_jwks(monkeypatch):
    settings = make_settings(
        monkeypatch,
        SUPABASE_URL="https://example.supabase.co",
        SUPABASE_JWKS_URL="https://example.supabase.co/auth/v1/.well-known/jwks.json",
    )
    def b64(value):
        return base64.urlsafe_b64encode(json.dumps(value).encode()).decode().rstrip("=")
    token = f"{b64({'alg': 'RS256', 'typ': 'JWT'})}.{b64({'sub': 'user-1'})}.c2ln"

    class FakeJwksClient:
        def get_signing_key_from_jwt(self, received):
            assert received == token
            return SimpleNamespace(key="fake-public-key")

    monkeypatch.setattr("app.core.security._jwks_client", lambda url: FakeJwksClient())
    monkeypatch.setattr(
        "app.core.security.jwt.decode",
        lambda received, key, algorithms, audience, issuer: {
            "sub": "user-1", "key": key, "algorithms": algorithms,
            "audience": audience, "issuer": issuer,
        },
    )
    claims = verify_supabase_token(token, settings)
    assert claims["algorithms"] == ["RS256"]
    assert claims["audience"] == "authenticated"


def test_gemini_missing_key_and_provider_error_fallback(monkeypatch):
    settings = make_settings(monkeypatch)
    result = asyncio.run(generate_grounded_answer(settings, "prompt"))
    assert result.answer is None
    assert result.unavailable_reason == "not_configured"

    settings = make_settings(monkeypatch, GEMINI_API_KEY="test-key", GEMINI_MODEL="gemini-test")

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.headers["x-goog-api-key"] == "test-key"
        return httpx.Response(500, json={"error": "nope"})

    result = asyncio.run(generate_grounded_answer(
        settings, "prompt", transport=httpx.MockTransport(handler)
    ))
    assert result.answer is None
    assert result.unavailable_reason == "provider_http_500"


@pytest.mark.parametrize(
    ("status_code", "provider_status"),
    [(403, "PERMISSION_DENIED"), (404, "NOT_FOUND")],
)
def test_gemini_http_error_diagnostics_are_safe(
    monkeypatch, caplog, status_code, provider_status
):
    settings = make_settings(
        monkeypatch, GEMINI_API_KEY="test-key", GEMINI_MODEL="gemini-test"
    )
    prompt = "private-prompt-that-must-not-be-logged"

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            status_code,
            json={
                "error": {
                    "code": status_code,
                    "message": f"Provider rejected test-key for this request. {'x' * 300}",
                    "status": provider_status,
                    "details": [{"debug": "full-response-detail-must-not-be-logged"}],
                }
            },
        )

    with caplog.at_level(logging.WARNING, logger="app.services.gemini"):
        result = asyncio.run(
            generate_grounded_answer(
                settings, prompt, transport=httpx.MockTransport(handler)
            )
        )

    assert result.answer is None
    assert result.unavailable_reason == f"provider_http_{status_code}"
    assert f"status={status_code}" in caplog.text
    assert "model=gemini-test" in caplog.text
    assert "Provider rejected [redacted]" in caplog.text
    assert "test-key" not in caplog.text
    assert prompt not in caplog.text
    assert "full-response-detail-must-not-be-logged" not in caplog.text
    assert "x" * 300 not in caplog.text


def test_gemini_invalid_json_is_invalid_response_and_logged_safely(monkeypatch, caplog):
    settings = make_settings(
        monkeypatch, GEMINI_API_KEY="test-key", GEMINI_MODEL="gemini-test"
    )

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, content=b"not-json test-key")

    with caplog.at_level(logging.WARNING, logger="app.services.gemini"):
        result = asyncio.run(
            generate_grounded_answer(
                settings, "prompt", transport=httpx.MockTransport(handler)
            )
        )

    assert result.answer is None
    assert result.unavailable_reason == "invalid_response"
    assert "error_type=JSONDecodeError" in caplog.text
    assert "model=gemini-test" in caplog.text
    assert "test-key" not in caplog.text
    assert "not-json" not in caplog.text


def test_gemini_provider_error_logged_safely(monkeypatch, caplog):
    settings = make_settings(
        monkeypatch, GEMINI_API_KEY="test-key", GEMINI_MODEL="gemini-test"
    )

    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.HTTPError("raw provider failure mentioning test-key")

    with caplog.at_level(logging.WARNING, logger="app.services.gemini"):
        result = asyncio.run(
            generate_grounded_answer(
                settings, "prompt", transport=httpx.MockTransport(handler)
            )
        )

    assert result.answer is None
    assert result.unavailable_reason == "provider_error"
    assert "error_type=HTTPError" in caplog.text
    assert "model=gemini-test" in caplog.text
    assert "test-key" not in caplog.text
    assert "raw provider failure" not in caplog.text


def test_gemini_success_extracts_answer_and_usage(monkeypatch):
    settings = make_settings(monkeypatch, GEMINI_API_KEY="test-key", GEMINI_MODEL="gemini-test")

    def handler(request: httpx.Request) -> httpx.Response:
        payload = json.loads(request.content.decode())
        assert payload["generationConfig"]["maxOutputTokens"] == 700
        return httpx.Response(200, json={
            "candidates": [{"content": {"parts": [{"text": "إجابة مؤسسة"}]}}],
            "usageMetadata": {"promptTokenCount": 10, "candidatesTokenCount": 4, "totalTokenCount": 14},
        })

    result = asyncio.run(generate_grounded_answer(
        settings, "prompt", transport=httpx.MockTransport(handler)
    ))
    assert result.answer == "إجابة مؤسسة"
    assert result.total_tokens == 14
