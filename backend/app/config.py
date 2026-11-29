import secrets
from functools import lru_cache
from typing import List, Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "Notifyy Me"

    DATABASE_URL: str = (
        "postgresql+asyncpg://dawalens:dawalens_dev_password@localhost:5432/dawalens"
    )
    VLM_BASE_URL: str = "http://localhost:11434/v1"
    VLM_MODEL: str = "google/medgemma-1.5-4b-it"
    VLM_API_KEY: str = "ollama"
    VLM_TIMEOUT_SECONDS: float = 30.0

    ENABLE_SURYA_OCR: bool = False

    # Multimodal Handwriting Vision Engines
    GEMINI_API_KEY: str = ""
    GROQ_API_KEY: str = ""
    OPENROUTER_API_KEY: str = ""
    VISION_MODEL_GEMINI: str = "gemini-2.5-flash"
    VISION_MODEL_GROQ: str = "meta-llama/llama-4-scout-17b-16e-instruct"

    # Auth & JWT
    JWT_SECRET_KEY: str = Field(default_factory=lambda: secrets.token_hex(32))
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    GOOGLE_CLIENT_ID: str = ""

    # Pluggable Multi-Provider SMS Gateway
    SMS_PROVIDER: Literal["mock", "fast2sms", "msg91", "twilio"] = "mock"
    FAST2SMS_API_KEY: str = ""
    FAST2SMS_SENDER_ID: str = "NTFYME"
    FAST2SMS_DLT_TEMPLATE_ID: str = ""
    MSG91_AUTH_KEY: str = ""
    MSG91_TEMPLATE_ID: str = ""
    MSG91_SENDER_ID: str = "NTFYME"
    TWILIO_ACCOUNT_SID: str = ""
    TWILIO_AUTH_TOKEN: str = ""
    TWILIO_FROM_NUMBER: str = ""

    RAZORPAY_KEY_ID: str = "rzp_test_placeholder"
    RAZORPAY_SECRET: str = "rzp_secret_placeholder"
    RAZORPAY_WEBHOOK_SECRET: str = "rzp_webhook_secret_placeholder"
    RAZORPAY_PRO_PLAN_ID: str = "plan_notifyyme_family_pro"

    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"
    FRONTEND_URL: str = ""
    CORS_ORIGIN_REGEX: str = r"https://.*\.vercel\.app"
    CONFIDENCE_THRESHOLD: float = 0.80
    FREE_MONTHLY_SCAN_LIMIT: int = 5

    @property
    def cors_origin_list(self) -> List[str]:
        raw = ",".join(filter(None, [self.CORS_ORIGINS, self.FRONTEND_URL]))
        origins = [o.strip().rstrip("/") for o in raw.split(",") if o.strip()]
        for local_origin in ("http://localhost:5173", "http://127.0.0.1:5173"):
            if local_origin not in origins:
                origins.append(local_origin)
        return list(dict.fromkeys(origins))


@lru_cache
def get_settings() -> Settings:
    return Settings()
