from datetime import date, datetime
from typing import Any, Dict, List, Literal, Optional
from uuid import UUID

from pydantic import BaseModel, Field

CLINICAL_SAFETY_DISCLAIMER = (
    "Notifyy Me is a medication organisation and clinical decision-support tool. "
    "Never start, stop, or substitute any prescribed medicine without consulting "
    "your doctor or licensed pharmacist."
)


class OCRBBoxItem(BaseModel):
    text: str
    bbox: List[float] = Field(min_length=4, max_length=4)  # [x1, y1, x2, y2] 0..1000
    block_type: str = "Line"
    confidence: float = 0.95


class RapidFuzzMatchItem(BaseModel):
    query: str
    matched_brand: str
    canonical_salt_key: str
    similarity_score: float
    unit_price_inr: float
    is_jan_aushadhi: bool = False


class ExtractedMedicineItem(BaseModel):
    brand_name: str
    dosage_form: Literal[
        "TABLET", "CAPSULE", "SYRUP", "INJECTION", "DROPS", "OTHER"
    ] = "TABLET"
    strength_text: Optional[str] = None
    inferred_salts: Optional[str] = None
    raw_frequency: str  # e.g., "1-0-1", "BD", "HS", "OD"
    morning_dose: float = 0.0
    afternoon_dose: float = 0.0
    night_dose: float = 0.0
    sos_only: bool = False
    food_timing: Literal["BEFORE_FOOD", "AFTER_FOOD", "ANY"] = "AFTER_FOOD"
    confidence: float = Field(ge=0.0, le=1.0)
    bbox: Optional[List[float]] = None  # [x1, y1, x2, y2] normalized 0..1000


class ExtractedBiomarkerItem(BaseModel):
    raw_test_name: str
    canonical_code: str  # 'HBA1C', 'CREATININE', 'EGFR', 'LDL', 'TSH', 'VIT_B12'
    observed_value: float
    unit: str
    ref_low: Optional[float] = None
    ref_high: Optional[float] = None
    confidence: float = Field(ge=0.0, le=1.0)


class DuplicateSaltAlert(BaseModel):
    severity: Literal["HIGH", "MEDIUM"]
    alert_type: Literal["EXACT_SALT_DUPLICATE", "PARTIAL_INGREDIENT_OVERLAP"]
    new_brand: str
    existing_brand: str
    shared_salts: str
    clinical_note: str


class GenericAlternativeItem(BaseModel):
    brand_name: str
    manufacturer: Optional[str] = None
    pack_size_label: Optional[str] = None
    unit_price_inr: float
    estimated_monthly_savings_inr: float
    is_jan_aushadhi: bool


class MedicationSavingsGroup(BaseModel):
    prescribed_brand: str
    canonical_salt: str
    match_confidence: float
    multi_salt_warning: Optional[str] = None
    prescribed_unit_price_inr: Optional[float] = None
    alternatives: List[GenericAlternativeItem] = []


class TelemetryBreakdown(BaseModel):
    preprocess_ms: int = 0
    ocr_ms: int = 0
    vlm_ms: int = 0
    salt_audit_ms: int = 0
    lab_audit_ms: int = 0
    total_ms: int = 0


class DocumentIngestResponse(BaseModel):
    document_id: UUID
    profile_id: UUID
    doc_type: Literal["PRESCRIPTION", "LAB_REPORT"]
    file_name: str
    pii_redacted_count: int = 0
    ocr_bboxes: List[OCRBBoxItem] = []
    rapidfuzz_matches: List[RapidFuzzMatchItem] = []
    extracted_medicines: List[ExtractedMedicineItem] = []
    extracted_biomarkers: List[ExtractedBiomarkerItem] = []
    low_confidence_items: List[ExtractedMedicineItem] = []
    duplicate_alerts: List[DuplicateSaltAlert] = []
    savings_analysis: List[MedicationSavingsGroup] = []
    telemetry_ms: TelemetryBreakdown
    extraction_engine: str = "rapidocr-cpu"
    extraction_notice: Optional[str] = None
    disclaimer: str = CLINICAL_SAFETY_DISCLAIMER


class MedicationAuditRequest(BaseModel):
    profile_id: UUID
    document_id: Optional[UUID] = None
    medicines: List[ExtractedMedicineItem]


class ActiveMedicationOut(BaseModel):
    id: UUID
    profile_id: UUID
    brand_name: str
    canonical_salt_key: Optional[str] = None
    salt_display: Optional[str] = None
    salt_count: int = 1
    morning_dose: float
    afternoon_dose: float
    night_dose: float
    sos_only: bool
    food_timing: str
    confidence_score: float
    needs_verification: bool
    is_active: bool
    taken_today: bool = False

    model_config = {"from_attributes": True}


class MedicationAuditResponse(BaseModel):
    saved_medications: List[ActiveMedicationOut]
    duplicate_alerts: List[DuplicateSaltAlert]
    savings_analysis: List[MedicationSavingsGroup]
    total_monthly_savings_inr: float
    disclaimer: str = CLINICAL_SAFETY_DISCLAIMER


class MedicationPatchRequest(BaseModel):
    is_active: Optional[bool] = None
    morning_dose: Optional[float] = None
    afternoon_dose: Optional[float] = None
    night_dose: Optional[float] = None
    sos_only: Optional[bool] = None
    food_timing: Optional[Literal["BEFORE_FOOD", "AFTER_FOOD", "ANY"]] = None


class ScheduleCardItem(BaseModel):
    id: UUID
    brand_name: str
    salt_display: Optional[str] = None
    dose_count: float
    food_timing: str
    needs_verification: bool
    taken_today: bool = False
    voice_text: str


class ProfileScheduleResponse(BaseModel):
    profile_id: UUID
    profile_name: str
    language: Literal["en", "hi", "te"]
    morning: List[ScheduleCardItem] = []
    afternoon: List[ScheduleCardItem] = []
    night: List[ScheduleCardItem] = []
    sos: List[ScheduleCardItem] = []
    full_routine_voice_text: str
    disclaimer: str = CLINICAL_SAFETY_DISCLAIMER


class BiomarkerPoint(BaseModel):
    report_date: date
    observed_value: float
    unit: str
    ref_low: Optional[float] = None
    ref_high: Optional[float] = None


class BiomarkerTrendSeries(BaseModel):
    biomarker_code: str
    biomarker_label: str
    unit: str
    ref_low: Optional[float] = None
    ref_high: Optional[float] = None
    latest_value: float
    latest_date: date
    status: Literal["NORMAL", "WATCHLIST_DRIFT", "OUT_OF_RANGE"]
    drift_direction: Optional[Literal["RISING", "FALLING", "STABLE"]] = None
    pct_delta: float = 0.0
    clinical_summary: str
    points: List[BiomarkerPoint] = []


class ProfileTrendsResponse(BaseModel):
    profile_id: UUID
    profile_name: str
    series: List[BiomarkerTrendSeries] = []
    disclaimer: str = CLINICAL_SAFETY_DISCLAIMER


class FamilyProfileCreate(BaseModel):
    full_name: str
    relation: Literal["Self", "Mother", "Father", "Spouse", "Child"]
    age: Optional[int] = None
    preferred_language: Literal["en", "hi", "te"] = "en"


class FamilyProfileUpdate(BaseModel):
    preferred_language: Optional[Literal["en", "hi", "te"]] = None
    full_name: Optional[str] = None
    age: Optional[int] = None


class FamilyProfileOut(BaseModel):
    id: UUID
    user_id: UUID
    full_name: str
    relation: str
    age: Optional[int] = None
    preferred_language: str
    active_med_count: int = 0
    created_at: datetime

    model_config = {"from_attributes": True}


class MedicineSearchOut(BaseModel):
    id: int
    brand_name: str
    manufacturer: Optional[str] = None
    mrp_inr: float
    pack_size_label: Optional[str] = None
    unit_count: int
    price_per_unit: float
    canonical_salt_key: str
    salt_display: str
    salt_count: int
    is_jan_aushadhi: bool


class LabObservationCreate(BaseModel):
    biomarker_code: str
    observed_value: float
    unit: Optional[str] = None
    ref_low: Optional[float] = None
    ref_high: Optional[float] = None
    report_date: date


class TTSRequest(BaseModel):
    text: str
    lang: Literal["en", "hi", "te"] = "en"


class RegisterRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=100)
    email: str = Field(min_length=5, max_length=160)
    phone_e164: str = Field(min_length=10, max_length=20)
    password: str = Field(min_length=8, max_length=128)


class LoginRequest(BaseModel):
    identifier: str = Field(min_length=3, max_length=160)  # email or +91 phone
    password: str = Field(min_length=1, max_length=128)


class OTPRequestPayload(BaseModel):
    phone_e164: str
    purpose: Literal["LOGIN", "VERIFY_PHONE"] = "LOGIN"


class OTPRequestResponse(BaseModel):
    status: str
    phone_masked: str
    expires_in_seconds: int
    sms_provider: str
    dev_otp_hint: Optional[str] = None


class OTPVerifyPayload(BaseModel):
    phone_e164: str
    code: str = Field(min_length=4, max_length=8)
    full_name: Optional[str] = None


class RefreshTokenPayload(BaseModel):
    refresh_token: str


class UserOut(BaseModel):
    id: UUID
    full_name: str
    email: Optional[str] = None
    phone_e164: Optional[str] = None
    avatar_url: Optional[str] = None
    auth_provider: str = "LOCAL"
    is_active: bool
    is_phone_verified: bool
    needs_phone_onboarding: bool = False
    plan_tier: str
    created_at: datetime

    model_config = {"from_attributes": True}


class AuthConfigResponse(BaseModel):
    google_client_id: str
    google_oauth_enabled: bool
    sms_provider: str


class SandboxGoogleUser(BaseModel):
    email: str
    name: str
    sub: str
    picture: Optional[str] = None


class GoogleAuthRequest(BaseModel):
    id_token: Optional[str] = None
    sandbox_google_user: Optional[SandboxGoogleUser] = None


class CompletePhoneRequest(BaseModel):
    phone_e164: str
    otp_code: Optional[str] = None
    sms_enabled: bool = True
    preferred_lang: Literal["en", "hi", "te"] = "en"
    alert_duplicate_salt: bool = True
    alert_pill_reminders: bool = True
    alert_lab_drift: bool = True


class AuthTokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in_seconds: int
    user: UserOut
    needs_phone_onboarding: bool = False


class NotificationOut(BaseModel):
    id: UUID
    user_id: UUID
    profile_id: Optional[UUID] = None
    category: str
    severity: str
    title: str
    message: str
    action_tab: str
    metadata_json: Optional[Dict[str, Any]] = None
    is_read: bool
    sms_dispatched: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class NotificationFeedResponse(BaseModel):
    unread_count: int
    items: List[NotificationOut]


class NotificationPreferenceOut(BaseModel):
    user_id: UUID
    phone_e164: Optional[str] = None
    sms_enabled: bool
    preferred_lang: str
    alert_duplicate_salt: bool
    alert_lab_drift: bool
    alert_pill_reminders: bool
    morning_time: str
    afternoon_time: str
    night_time: str
    quiet_hours_start: str
    quiet_hours_end: str
    active_sms_provider: str = "mock"

    model_config = {"from_attributes": True}


class NotificationPreferenceUpdate(BaseModel):
    phone_e164: Optional[str] = None
    sms_enabled: Optional[bool] = None
    preferred_lang: Optional[Literal["en", "hi", "te"]] = None
    alert_duplicate_salt: Optional[bool] = None
    alert_lab_drift: Optional[bool] = None
    alert_pill_reminders: Optional[bool] = None
    morning_time: Optional[str] = None
    afternoon_time: Optional[str] = None
    night_time: Optional[str] = None
    quiet_hours_start: Optional[str] = None
    quiet_hours_end: Optional[str] = None


class TestSMSRequest(BaseModel):
    profile_id: Optional[UUID] = None
    template_key: Literal["PILL_REMINDER", "DUPLICATE_SALT_ALERT"] = "PILL_REMINDER"


class SMSDispatchLogOut(BaseModel):
    id: UUID
    recipient_masked: str
    provider: str
    template_key: str
    language: str
    message_body: str
    status: str
    provider_message_id: str
    error_detail: Optional[str] = None
    created_at: datetime

    model_config = {"from_attributes": True}


class SystemIntegrationsOut(BaseModel):
    gemini_vision_configured: bool
    groq_vision_configured: bool
    openrouter_vision_configured: bool
    ollama_online: bool
    rapidocr_available: bool
    vision_model_gemini: str
    vision_model_groq: str
    sms_provider: str
    fast2sms_configured: bool
    msg91_configured: bool


class SystemIntegrationsUpdate(BaseModel):
    gemini_api_key: Optional[str] = None
    groq_api_key: Optional[str] = None
    openrouter_api_key: Optional[str] = None
    sms_provider: Optional[Literal["mock", "fast2sms", "msg91", "twilio"]] = None
    fast2sms_api_key: Optional[str] = None
    msg91_auth_key: Optional[str] = None


class SandboxCaseOut(BaseModel):
    case_id: str
    title: str
    subtitle: str
    doc_type: Literal["PRESCRIPTION", "LAB_REPORT"]
    target_relation: str
    description: str
    preview_image_svg: Optional[str] = None
    ocr_bboxes: List[OCRBBoxItem] = []
    rapidfuzz_matches: List[RapidFuzzMatchItem] = []
    extracted_medicines: List[ExtractedMedicineItem] = []
    extracted_biomarkers: List[ExtractedBiomarkerItem] = []
    duplicate_alerts: List[DuplicateSaltAlert] = []
    savings_analysis: List[MedicationSavingsGroup] = []
    total_monthly_savings_inr: float = 0.0
    lab_trends: List[BiomarkerTrendSeries] = []
    telemetry_ms: TelemetryBreakdown


class BillingOrderRequest(BaseModel):
    user_id: Optional[UUID] = None
    plan_tier: Literal["PRO"] = "PRO"


class BillingOrderResponse(BaseModel):
    order_id: str
    amount_paise: int
    currency: str = "INR"
    key_id: str
    plan_name: str
