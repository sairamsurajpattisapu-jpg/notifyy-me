import re
from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Dict, Optional
from uuid import UUID, uuid4

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.models import SMSDispatchLog

_INDIAN_E164_RE = re.compile(r"^\+91[6-9]\d{9}$")


def normalize_indian_phone(raw: str) -> str:
    """Normalize 10-digit or +91 Indian mobile number to strict E.164 (+91XXXXXXXXXX)."""
    digits = re.sub(r"[\s\-\(\)]", "", raw.strip())
    if digits.startswith("0") and len(digits) == 11:
        digits = "+91" + digits[1:]
    elif len(digits) == 10 and digits[0] in "6789":
        digits = "+91" + digits
    elif digits.startswith("91") and len(digits) == 12:
        digits = "+" + digits
    if not _INDIAN_E164_RE.match(digits):
        raise ValueError("Invalid Indian mobile number. Expected +91 followed by 10 digits.")
    return digits


def mask_phone_dpdp(phone_e164: str) -> str:
    """Mask middle digits for DPDP Act privacy (+91-98XXXX3210)."""
    if len(phone_e164) >= 13:
        return f"{phone_e164[:3]}-{phone_e164[3:5]}XXXX{phone_e164[-4:]}"
    return "+91-XXXXXX" + phone_e164[-4:]


# Localized Indian DLT-ready SMS templates
_TEMPLATES: Dict[str, Dict[str, str]] = {
    "OTP_LOGIN": {
        "en": "Your Notifyy Me verification OTP is {otp}. Valid for 5 minutes. Do not share this code with anyone.",
        "hi": "आपका Notifyy Me सत्यापन OTP {otp} है। यह 5 मिनट के लिए वैध है। इसे किसी के साथ साझा न करें।",
        "te": "మీ Notifyy Me ధృవీకరణ OTP {otp}. ఇది 5 నిమిషాలు చెల్లుతుంది. దీనిని ఎవరితోనూ పంచుకోకండి.",
    },
    "DUPLICATE_SALT_ALERT": {
        "en": "Notifyy Me Alert for {profile_name}: {new_brand} shares active salt ({salt}) with existing {existing_brand}. Consult your doctor before taking both.",
        "hi": "Notifyy Me अलर्ट ({profile_name}): {new_brand} और {existing_brand} में समान सॉल्ट ({salt}) है। दोनों साथ लेने से पहले डॉक्टर से सलाह लें।",
        "te": "Notifyy Me హెచ్చరిక ({profile_name}): {new_brand} మరియు {existing_brand} లో ఒకే సాల్ట్ ({salt}) ఉంది. డాక్టర్‌ను సంప్రదించండి.",
    },
    "PILL_REMINDER": {
        "en": "Notifyy Me Reminder ({slot}): Time for {profile_name} to take {med_summary} ({food_timing}).",
        "hi": "Notifyy Me रिमाइंडर ({slot}): {profile_name} के लिए {med_summary} ({food_timing}) लेने का समय हो गया है।",
        "te": "Notifyy Me రిమైండర్ ({slot}): {profile_name} {med_summary} ({food_timing}) వేసుకునే సమయం అయింది.",
    },
    "LAB_DRIFT_ALERT": {
        "en": "Notifyy Me Health Watch for {profile_name}: {biomarker} shows a {delta}% drift ({value} {unit}). Review Doctor Brief before next visit.",
        "hi": "Notifyy Me हेल्थ वॉच ({profile_name}): {biomarker} में {delta}% बदलाव ({value} {unit}) दिखा है। डॉक्टर ब्रीफ देखें।",
        "te": "Notifyy Me హెల్త్ వాచ్ ({profile_name}): {biomarker} లో {delta}% మార్పు ({value} {unit}) కనిపించింది. డాక్టర్ బ్రీఫ్ చూడండి.",
    },
    "WELCOME_ALERT": {
        "en": "Welcome to Notifyy Me, {name}! Your mobile number is now linked for cross-doctor duplicate salt alerts, daily pill reminders, and lab drift warnings.",
        "hi": "Notifyy Me में आपका स्वागत है, {name}! डुप्लिकेट दवा अलर्ट और दैनिक दवा रिमाइंडर के लिए आपका मोबाइल नंबर जुड़ गया है।",
        "te": "Notifyy Me కి స్వాగతం, {name}! డూప్లికేట్ మందుల హెచ్చరికలు మరియు రోజువారీ మందుల రిమైండర్ల కోసం మీ మొబైల్ నంబర్ జతచేయబడింది.",
    },
}


def render_sms_template(template_key: str, lang: str, **kwargs: str) -> str:
    tpl_group = _TEMPLATES.get(template_key, _TEMPLATES["PILL_REMINDER"])
    tpl = tpl_group.get(lang, tpl_group["en"])
    return tpl.format(**kwargs)


@dataclass
class SMSResult:
    provider: str
    status: str  # DELIVERED_SANDBOX | SENT | FAILED_FALLBACK
    provider_message_id: str
    error_detail: Optional[str] = None


class BaseSMSProvider(ABC):
    name: str

    @abstractmethod
    async def send(self, phone_e164: str, message: str, template_key: str) -> SMSResult:
        raise NotImplementedError


class MockConsoleSMSProvider(BaseSMSProvider):
    name = "mock"

    async def send(self, phone_e164: str, message: str, template_key: str) -> SMSResult:
        msg_id = f"mock_{uuid4().hex[:12]}"
        print(
            f"\n[Notifyy Me SMS SANDBOX] To={mask_phone_dpdp(phone_e164)} "
            f"Template={template_key} ID={msg_id}\n  Body: {message}\n",
            flush=True,
        )
        return SMSResult(
            provider="mock",
            status="DELIVERED_SANDBOX",
            provider_message_id=msg_id,
        )


class Fast2SMSProvider(BaseSMSProvider):
    name = "fast2sms"

    async def send(self, phone_e164: str, message: str, template_key: str) -> SMSResult:
        settings = get_settings()
        if not settings.FAST2SMS_API_KEY:
            raise RuntimeError("FAST2SMS_API_KEY not configured")
        number_10 = phone_e164.replace("+91", "")
        payload = {
            "route": "dlt" if settings.FAST2SMS_DLT_TEMPLATE_ID else "q",
            "sender_id": settings.FAST2SMS_SENDER_ID,
            "message": settings.FAST2SMS_DLT_TEMPLATE_ID or message,
            "variables_values": message if settings.FAST2SMS_DLT_TEMPLATE_ID else "",
            "numbers": number_10,
        }
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(
                "https://www.fast2sms.com/dev/bulkV2",
                headers={"authorization": settings.FAST2SMS_API_KEY},
                json=payload,
            )
            data = resp.json()
            if resp.status_code >= 400 or not data.get("return", False):
                raise RuntimeError(f"Fast2SMS error: {data}")
            req_id = str(data.get("request_id", uuid4().hex[:10]))
            return SMSResult(
                provider="fast2sms",
                status="SENT",
                provider_message_id=req_id,
            )


class MSG91Provider(BaseSMSProvider):
    name = "msg91"

    async def send(self, phone_e164: str, message: str, template_key: str) -> SMSResult:
        settings = get_settings()
        if not settings.MSG91_AUTH_KEY:
            raise RuntimeError("MSG91_AUTH_KEY not configured")
        payload = {
            "template_id": settings.MSG91_TEMPLATE_ID,
            "sender": settings.MSG91_SENDER_ID,
            "short_url": "0",
            "recipients": [{"mobiles": phone_e164.lstrip("+"), "var1": message}],
        }
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(
                "https://control.msg91.com/api/v5/flow/",
                headers={"authkey": settings.MSG91_AUTH_KEY},
                json=payload,
            )
            if resp.status_code >= 400:
                raise RuntimeError(f"MSG91 HTTP {resp.status_code}: {resp.text}")
            data = resp.json()
            return SMSResult(
                provider="msg91",
                status="SENT",
                provider_message_id=str(data.get("request_id", uuid4().hex[:10])),
            )


class TwilioProvider(BaseSMSProvider):
    name = "twilio"

    async def send(self, phone_e164: str, message: str, template_key: str) -> SMSResult:
        settings = get_settings()
        if not settings.TWILIO_ACCOUNT_SID or not settings.TWILIO_AUTH_TOKEN:
            raise RuntimeError("Twilio credentials not configured")
        url = (
            f"https://api.twilio.com/2010-04-01/Accounts/"
            f"{settings.TWILIO_ACCOUNT_SID}/Messages.json"
        )
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(
                url,
                auth=(settings.TWILIO_ACCOUNT_SID, settings.TWILIO_AUTH_TOKEN),
                data={
                    "From": settings.TWILIO_FROM_NUMBER,
                    "To": phone_e164,
                    "Body": message,
                },
            )
            if resp.status_code >= 400:
                raise RuntimeError(f"Twilio HTTP {resp.status_code}: {resp.text}")
            data = resp.json()
            return SMSResult(
                provider="twilio",
                status="SENT",
                provider_message_id=str(data.get("sid", uuid4().hex[:10])),
            )


def _select_provider(provider_name: str) -> BaseSMSProvider:
    mapping: Dict[str, BaseSMSProvider] = {
        "mock": MockConsoleSMSProvider(),
        "fast2sms": Fast2SMSProvider(),
        "msg91": MSG91Provider(),
        "twilio": TwilioProvider(),
    }
    return mapping.get(provider_name, MockConsoleSMSProvider())


async def dispatch_sms(
    db: AsyncSession,
    phone_e164: str,
    template_key: str,
    language: str = "en",
    user_id: Optional[UUID] = None,
    profile_id: Optional[UUID] = None,
    **template_vars: str,
) -> SMSDispatchLog:
    """
    Dispatch SMS via configured SMS_PROVIDER with automatic fallback to
    MockConsoleSMSProvider if keys are missing or network is unreachable.
    """
    settings = get_settings()
    normalized = normalize_indian_phone(phone_e164)
    body = render_sms_template(template_key, language, **template_vars)
    provider = _select_provider(settings.SMS_PROVIDER)

    try:
        result = await provider.send(normalized, body, template_key)
    except Exception as exc:
        fallback = await MockConsoleSMSProvider().send(normalized, body, template_key)
        result = SMSResult(
            provider=settings.SMS_PROVIDER,
            status="FAILED_FALLBACK",
            provider_message_id=fallback.provider_message_id,
            error_detail=str(exc),
        )

    log_row = SMSDispatchLog(
        user_id=user_id,
        profile_id=profile_id,
        recipient_masked=mask_phone_dpdp(normalized),
        recipient_e164=normalized,
        provider=result.provider,
        template_key=template_key,
        language=language if language in ("en", "hi", "te") else "en",
        message_body=body,
        status=result.status,
        provider_message_id=result.provider_message_id,
        error_detail=result.error_detail,
    )
    db.add(log_row)
    await db.flush()
    return log_row
