from functools import lru_cache
import os


_TRUE_VALUES = {"1", "true", "yes", "on"}
_FALSE_VALUES = {"0", "false", "no", "off"}


def _bool(name: str, default: bool = False) -> bool:
    """Fail closed on a misspelled boolean env value.

    Silently treating an unknown value as False turned a typo in
    DISCOVERY_RESPECT_ROBOTS into "ignore robots.txt" and a typo in
    ALLOW_DEV_AUTH into an unreviewed auth posture. An unrecognized
    value now stops startup with the variable named (never its
    value), so the operator fixes the env instead of running with a
    silently flipped safety switch. Empty means unset."""
    value = os.getenv(name)
    if value is None or not value.strip():
        return default
    normalized = value.strip().lower()
    if normalized in _TRUE_VALUES:
        return True
    if normalized in _FALSE_VALUES:
        return False
    raise ValueError(
        f"{name} must be a boolean (1/0, true/false, yes/no, on/off)"
    )


def _int(name: str, default: int) -> int:
    try:
        return int(os.getenv(name, str(default)))
    except ValueError:
        return default


def _float(name: str, default: float) -> float:
    try:
        return float(os.getenv(name, str(default)))
    except ValueError:
        return default


class Settings:
    """Environment-backed settings. Secrets are read only on the server."""

    def __init__(self) -> None:
        self.environment = os.getenv("ENVIRONMENT", "local").strip().lower()
        self.allow_dev_auth = _bool("ALLOW_DEV_AUTH")
        default_backend = "memory" if self.environment in {"local", "dev", "development", "test"} else "supabase"
        self.repository_backend = os.getenv("REPOSITORY_BACKEND", default_backend).strip().lower()

        self.supabase_url = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
        self.supabase_anon_key = os.getenv("SUPABASE_ANON_KEY", "").strip()
        # Newer Supabase projects may call the server key a secret key.
        # Either alias is server-only; never expose it via NEXT_PUBLIC_*.
        self.supabase_service_role_key = (
            os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
            or os.getenv("SUPABASE_SECRET_KEY", "").strip()
        )
        self.supabase_jwt_secret = os.getenv("SUPABASE_JWT_SECRET", "").strip()
        self.supabase_jwks_url = os.getenv("SUPABASE_JWKS_URL", "").strip()
        if not self.supabase_jwks_url and self.supabase_url:
            self.supabase_jwks_url = f"{self.supabase_url}/auth/v1/.well-known/jwks.json"
        self.supabase_jwt_issuer = os.getenv("SUPABASE_JWT_ISSUER", "").strip()
        if not self.supabase_jwt_issuer and self.supabase_url:
            self.supabase_jwt_issuer = f"{self.supabase_url}/auth/v1"
        self.supabase_timeout_seconds = _float("SUPABASE_TIMEOUT_SECONDS", 15.0)

        self.gemini_api_key = os.getenv("GEMINI_API_KEY", "").strip()
        self.gemini_model = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite").strip()
        self.gemini_timeout_seconds = _float("GEMINI_TIMEOUT_SECONDS", 30.0)
        self.gemini_max_output_tokens = _int("GEMINI_MAX_OUTPUT_TOKENS", 700)
        self.gemini_temperature = _float("GEMINI_TEMPERATURE", 0.2)
        self.ai_daily_message_limit = _int("AI_DAILY_MESSAGE_LIMIT", 50)
        self.ai_daily_tool_limit = _int("AI_DAILY_TOOL_LIMIT", 100)
        # Hard daily ceiling on assistant Gemini calls across ALL
        # users (Africa/Cairo day), counted from persisted usage
        # records reserved before each call. The per-user limit alone
        # lets every account spend 50/day (plus repair retries)
        # against one free-tier key. 0 disables assistant Gemini
        # calls entirely (deterministic answers still work).
        self.ai_daily_total_limit = _int("AI_DAILY_TOTAL_LIMIT", 500)

        self.whatsapp_verify_token = os.getenv("WHATSAPP_VERIFY_TOKEN", "").strip()
        self.whatsapp_app_secret = os.getenv("WHATSAPP_APP_SECRET", "").strip()
        self.whatsapp_access_token = os.getenv("WHATSAPP_ACCESS_TOKEN", "").strip()
        self.whatsapp_phone_number_id = os.getenv("WHATSAPP_PHONE_NUMBER_ID", "").strip()
        self.whatsapp_deadline_template_name = os.getenv(
            "WHATSAPP_DEADLINE_TEMPLATE_NAME", "summ_deadline_reminder"
        ).strip()
        self.whatsapp_deadline_template_language = os.getenv(
            "WHATSAPP_DEADLINE_TEMPLATE_LANGUAGE", "ar_EG"
        ).strip()
        # Opportunity discovery (admin review only; never auto-publishes).
        # All limits are hard caps enforced again in the discovery service.
        self.discovery_enabled = _bool("DISCOVERY_ENABLED", True)
        # Scheduled runs must be able to check every enabled, due source
        # (13 today) in one hourly pass; the old default of 10 silently
        # cut the list before frequency was even considered. Page budget
        # is allocated listing-first in the service, so 60 pages still
        # covers every listing plus a fair share of detail pages.
        self.discovery_max_sources = _int("DISCOVERY_MAX_SOURCES", 40)
        self.discovery_max_pages = _int("DISCOVERY_MAX_PAGES", 90)
        self.discovery_max_candidates_per_source = _int(
            "DISCOVERY_MAX_CANDIDATES_PER_SOURCE", 40
        )
        self.discovery_timeout_seconds = _float("DISCOVERY_TIMEOUT_SECONDS", 8.0)
        # Interactive admin runs must return partial results promptly;
        # scheduled/CLI runs keep the larger caps above and a longer budget.
        self.discovery_interactive_deadline_seconds = _float(
            "DISCOVERY_INTERACTIVE_DEADLINE_SECONDS", 75.0
        )
        self.discovery_scheduled_deadline_seconds = _float(
            "DISCOVERY_SCHEDULED_DEADLINE_SECONDS", 600.0
        )
        self.discovery_concurrency = _int("DISCOVERY_CONCURRENCY", 4)
        self.discovery_per_host_concurrency = _int(
            "DISCOVERY_PER_HOST_CONCURRENCY", 2
        )
        self.discovery_interactive_max_sources = _int(
            "DISCOVERY_INTERACTIVE_MAX_SOURCES", 10
        )
        self.discovery_interactive_max_pages = _int(
            "DISCOVERY_INTERACTIVE_MAX_PAGES", 36
        )
        self.discovery_interactive_max_candidates_per_source = _int(
            "DISCOVERY_INTERACTIVE_MAX_CANDIDATES_PER_SOURCE", 12
        )
        self.discovery_max_response_bytes = _int(
            "DISCOVERY_MAX_RESPONSE_BYTES", 2_000_000
        )
        self.discovery_user_agent = os.getenv(
            "DISCOVERY_USER_AGENT", "SUMM-Discovery/1.0"
        ).strip() or "SUMM-Discovery/1.0"
        self.discovery_respect_robots = _bool("DISCOVERY_RESPECT_ROBOTS", True)
        # Gemini enrichment is opt-in on top of a configured server key; the
        # deterministic extractor always runs first and remains the fallback.
        self.discovery_gemini_enabled = _bool("DISCOVERY_GEMINI_ENABLED")
        self.discovery_gemini_max_candidates = _int(
            "DISCOVERY_GEMINI_MAX_CANDIDATES", 10
        )
        # Hard daily ceiling across ALL discovery runs (manual, scheduled,
        # CLI), counted per Africa/Cairo calendar day from persisted
        # usage_records. The per-run cap above alone would allow
        # 10/hour x 24 scheduled runs. 0 disables Gemini enrichment.
        self.discovery_gemini_daily_limit = _int(
            "DISCOVERY_GEMINI_DAILY_LIMIT", 50
        )
        self.cors_origins = [
            origin.strip().rstrip("/")
            for origin in os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",")
            if origin.strip()
        ]

    @property
    def is_production(self) -> bool:
        return self.environment in {"production", "prod", "staging"}

    @property
    def integrations(self) -> dict[str, bool]:
        return {
            "supabase": bool(self.supabase_url and self.supabase_anon_key),
            "supabase_service_role": bool(self.supabase_service_role_key),
            "supabase_jwt": bool(self.supabase_jwt_secret or self.supabase_jwks_url),
            "gemini": bool(self.gemini_api_key),
            "discovery": bool(self.discovery_enabled),
            "discovery_gemini": bool(
                self.discovery_gemini_enabled and self.gemini_api_key
            ),
            "whatsapp": bool(
                self.whatsapp_verify_token
                and self.whatsapp_app_secret
                and self.whatsapp_access_token
                and self.whatsapp_phone_number_id
            ),
        }

    def configuration_errors(self) -> list[str]:
        errors: list[str] = []
        if self.environment not in {
            "local", "dev", "development", "test",
            "staging", "production", "prod",
        }:
            # A typo (e.g. ENVIRONMENT=prodution) must fail closed
            # instead of silently disabling every production guard
            # (dev-auth ban, supabase repository, exact CORS).
            errors.append(
                "ENVIRONMENT must be one of local/dev/development/test/"
                "staging/production/prod"
            )
        if self.repository_backend not in {"memory", "supabase"}:
            errors.append("REPOSITORY_BACKEND must be 'memory' or 'supabase'")
        if self.is_production and self.allow_dev_auth:
            errors.append("ALLOW_DEV_AUTH must be false in production/staging")
        if self.is_production and self.repository_backend != "supabase":
            errors.append("REPOSITORY_BACKEND must be 'supabase' in production/staging")
        if self.repository_backend == "supabase":
            if not self.supabase_url:
                errors.append("SUPABASE_URL is required for the Supabase repository")
            if not self.supabase_service_role_key:
                errors.append(
                    "SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_SECRET_KEY) is required "
                    "for the Supabase repository"
                )
        if self.is_production:
            if not self.cors_origins or "*" in self.cors_origins:
                errors.append("CORS_ORIGINS must list exact frontend origins in production/staging")
            elif any(
                not origin.startswith("https://")
                and "://localhost" not in origin
                and "://127.0.0.1" not in origin
                for origin in self.cors_origins
            ):
                errors.append("CORS_ORIGINS must be https origins in production/staging")
            if self.supabase_url and not self.supabase_url.startswith("https://"):
                errors.append("SUPABASE_URL must be https in production/staging")
            if not (self.supabase_jwt_secret or self.supabase_jwks_url):
                errors.append("Supabase JWT verification is not configured")
        if self.supabase_timeout_seconds <= 0:
            errors.append("SUPABASE_TIMEOUT_SECONDS must be positive")
        if self.gemini_timeout_seconds <= 0:
            errors.append("GEMINI_TIMEOUT_SECONDS must be positive")
        if self.gemini_max_output_tokens <= 0:
            errors.append("GEMINI_MAX_OUTPUT_TOKENS must be positive")
        if self.ai_daily_message_limit < 0 or self.ai_daily_tool_limit < 0:
            errors.append("AI daily limits cannot be negative")
        if not 0 <= self.ai_daily_total_limit <= 100_000:
            errors.append("AI_DAILY_TOTAL_LIMIT must be between 0 and 100000")
        if not 1 <= self.discovery_max_sources <= 50:
            errors.append("DISCOVERY_MAX_SOURCES must be between 1 and 50")
        if not 1 <= self.discovery_max_pages <= 500:
            errors.append("DISCOVERY_MAX_PAGES must be between 1 and 500")
        if not 1 <= self.discovery_max_candidates_per_source <= 200:
            errors.append(
                "DISCOVERY_MAX_CANDIDATES_PER_SOURCE must be between 1 and 200"
            )
        if not 0 < self.discovery_timeout_seconds <= 30:
            errors.append("DISCOVERY_TIMEOUT_SECONDS must be between 0 and 30")
        if not 1 <= self.discovery_interactive_deadline_seconds <= 75:
            errors.append(
                "DISCOVERY_INTERACTIVE_DEADLINE_SECONDS must be between 1 and 75"
            )
        if not 30 <= self.discovery_scheduled_deadline_seconds <= 3600:
            errors.append(
                "DISCOVERY_SCHEDULED_DEADLINE_SECONDS must be between 30 and 3600"
            )
        if not 1 <= self.discovery_concurrency <= 8:
            errors.append("DISCOVERY_CONCURRENCY must be between 1 and 8")
        if not 1 <= self.discovery_per_host_concurrency <= 4:
            errors.append(
                "DISCOVERY_PER_HOST_CONCURRENCY must be between 1 and 4"
            )
        if not 1 <= self.discovery_interactive_max_sources <= 50:
            errors.append(
                "DISCOVERY_INTERACTIVE_MAX_SOURCES must be between 1 and 50"
            )
        if not 1 <= self.discovery_interactive_max_pages <= 500:
            errors.append(
                "DISCOVERY_INTERACTIVE_MAX_PAGES must be between 1 and 500"
            )
        if not 1 <= self.discovery_interactive_max_candidates_per_source <= 200:
            errors.append(
                "DISCOVERY_INTERACTIVE_MAX_CANDIDATES_PER_SOURCE must be "
                "between 1 and 200"
            )
        if not 10_000 <= self.discovery_max_response_bytes <= 20_000_000:
            errors.append(
                "DISCOVERY_MAX_RESPONSE_BYTES must be between 10000 and 20000000"
            )
        if self.discovery_gemini_max_candidates < 0:
            errors.append("DISCOVERY_GEMINI_MAX_CANDIDATES cannot be negative")
        if not 0 <= self.discovery_gemini_daily_limit <= 1000:
            errors.append(
                "DISCOVERY_GEMINI_DAILY_LIMIT must be between 0 and 1000"
            )
        return errors

    def validate(self) -> None:
        errors = self.configuration_errors()
        if errors:
            raise RuntimeError("Invalid SUMM backend configuration: " + "; ".join(errors))


@lru_cache
def get_settings() -> Settings:
    return Settings()
