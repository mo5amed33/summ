from functools import lru_cache
import os


class Settings:
    """Environment-backed settings. Secrets are read only on the server."""

    def __init__(self) -> None:
        self.environment = os.getenv("ENVIRONMENT", "local")
        self.allow_dev_auth = os.getenv("ALLOW_DEV_AUTH", "false").lower() == "true"
        self.supabase_url = os.getenv("SUPABASE_URL", "")
        self.supabase_anon_key = os.getenv("SUPABASE_ANON_KEY", "")
        self.supabase_service_role_key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")
        self.supabase_jwt_secret = os.getenv("SUPABASE_JWT_SECRET", "")
        self.gemini_api_key = os.getenv("GEMINI_API_KEY", "")
        self.gemini_model = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
        self.whatsapp_verify_token = os.getenv("WHATSAPP_VERIFY_TOKEN", "")
        self.whatsapp_app_secret = os.getenv("WHATSAPP_APP_SECRET", "")
        self.whatsapp_access_token = os.getenv("WHATSAPP_ACCESS_TOKEN", "")
        self.whatsapp_phone_number_id = os.getenv("WHATSAPP_PHONE_NUMBER_ID", "")
        self.cors_origins = [
            origin.strip()
            for origin in os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",")
            if origin.strip()
        ]

    @property
    def integrations(self) -> dict[str, bool]:
        return {
            "supabase": bool(self.supabase_url and self.supabase_anon_key),
            "supabase_service_role": bool(self.supabase_service_role_key),
            "gemini": bool(self.gemini_api_key),
            "whatsapp": bool(
                self.whatsapp_verify_token
                and self.whatsapp_app_secret
                and self.whatsapp_access_token
                and self.whatsapp_phone_number_id
            ),
        }


@lru_cache
def get_settings() -> Settings:
    return Settings()
