import os

os.environ["ENVIRONMENT"] = "test"
os.environ["REPOSITORY_BACKEND"] = "memory"
os.environ["ALLOW_DEV_AUTH"] = "true"
os.environ["WHATSAPP_VERIFY_TOKEN"] = "test-verify-token"
os.environ["WHATSAPP_APP_SECRET"] = "test-app-secret"

import pytest
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.main import app

get_settings.cache_clear()


@pytest.fixture()
def client() -> TestClient:
    return TestClient(app)


@pytest.fixture()
def student_headers() -> dict[str, str]:
    return {"X-Dev-User": "dev-student"}


@pytest.fixture()
def admin_headers() -> dict[str, str]:
    return {"X-Dev-User": "dev-admin", "X-Dev-Role": "admin"}
