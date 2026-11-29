from pathlib import Path
import re

import httpx
from fastapi import APIRouter, Depends

from app.config import get_settings
from app.models import User
from app.schemas import SystemIntegrationsOut, SystemIntegrationsUpdate
from app.services.auth_service import get_current_user
from app.services.ocr_service import is_rapidocr_available

router = APIRouter(prefix="/api/v1/system", tags=["System"])

_ENV_PATH = Path(__file__).resolve().parents[2] / ".env"


async def _is_ollama_online() -> bool:
    settings = get_settings()
    ollama_host = settings.VLM_BASE_URL.replace("/v1", "").rstrip("/")
    try:
        async with httpx.AsyncClient(timeout=1.2) as client:
            r = await client.get(f"{ollama_host}/api/tags")
            return r.status_code == 200
    except Exception:
        return False


def _upsert_env_key(key: str, value: str) -> None:
    if not _ENV_PATH.exists():
        return
    content = _ENV_PATH.read_text(encoding="utf-8")
    escaped = value.replace('"', '\\"')
    line_str = f'{key}="{escaped}"'
    pattern = re.compile(rf"(?m)^{re.escape(key)}=.*$")
    if pattern.search(content):
        content = pattern.sub(line_str, content)
    else:
        content = content.rstrip() + f"\n{line_str}\n"
    _ENV_PATH.write_text(content, encoding="utf-8")


async def _build_status() -> SystemIntegrationsOut:
    settings = get_settings()
    ollama_up = await _is_ollama_online()
    return SystemIntegrationsOut(
        gemini_vision_configured=bool(settings.GEMINI_API_KEY.strip()),
        groq_vision_configured=bool(settings.GROQ_API_KEY.strip()),
        openrouter_vision_configured=bool(settings.OPENROUTER_API_KEY.strip()),
        ollama_online=ollama_up,
        rapidocr_available=is_rapidocr_available(),
        vision_model_gemini=settings.VISION_MODEL_GEMINI,
        vision_model_groq=settings.VISION_MODEL_GROQ,
        sms_provider=settings.SMS_PROVIDER,
        fast2sms_configured=bool(settings.FAST2SMS_API_KEY.strip()),
        msg91_configured=bool(settings.MSG91_AUTH_KEY.strip()),
    )


@router.get("/integrations", response_model=SystemIntegrationsOut)
async def get_integrations(_: User = Depends(get_current_user)):
    return await _build_status()


@router.post("/integrations", response_model=SystemIntegrationsOut)
async def update_integrations(
    payload: SystemIntegrationsUpdate,
    _: User = Depends(get_current_user),
):
    settings = get_settings()
    mapping = {
        "gemini_api_key": ("GEMINI_API_KEY", payload.gemini_api_key),
        "groq_api_key": ("GROQ_API_KEY", payload.groq_api_key),
        "openrouter_api_key": ("OPENROUTER_API_KEY", payload.openrouter_api_key),
        "sms_provider": ("SMS_PROVIDER", payload.sms_provider),
        "fast2sms_api_key": ("FAST2SMS_API_KEY", payload.fast2sms_api_key),
        "msg91_auth_key": ("MSG91_AUTH_KEY", payload.msg91_auth_key),
    }
    for _, (env_key, val) in mapping.items():
        if val is not None:
            cleaned = val.strip()
            setattr(settings, env_key, cleaned)
            _upsert_env_key(env_key, cleaned)

    return await _build_status()
