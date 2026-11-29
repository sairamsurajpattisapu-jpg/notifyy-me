export type SupportedLanguage = "en" | "hi" | "te";
export type DocType = "PRESCRIPTION" | "LAB_REPORT";

export const CLINICAL_SAFETY_DISCLAIMER =
  "Notifyy Me is a medication organisation and clinical decision-support tool. " +
  "Never start, stop, or substitute any prescribed medicine without consulting " +
  "your doctor or licensed pharmacist.";

export interface OCRBBoxItem {
  text: string;
  bbox: [number, number, number, number]; // [x1, y1, x2, y2] 0..1000
  block_type: string;
  confidence?: number;
}

export interface RapidFuzzMatchItem {
  query: string;
  matched_brand: string;
  canonical_salt_key: string;
  similarity_score: number;
  unit_price_inr: number;
  is_jan_aushadhi: boolean;
}

export interface ExtractedMedicineItem {
  brand_name: string;
  dosage_form: "TABLET" | "CAPSULE" | "SYRUP" | "INJECTION" | "DROPS" | "OTHER";
  strength_text?: string | null;
  inferred_salts?: string | null;
  raw_frequency: string;
  morning_dose: number;
  afternoon_dose: number;
  night_dose: number;
  sos_only: boolean;
  food_timing: "BEFORE_FOOD" | "AFTER_FOOD" | "ANY";
  confidence: number;
  bbox?: [number, number, number, number] | null;
}

export interface ExtractedBiomarkerItem {
  raw_test_name: string;
  canonical_code: string;
  observed_value: number;
  unit: string;
  ref_low?: number | null;
  ref_high?: number | null;
  confidence: number;
}

export interface DuplicateSaltAlert {
  severity: "HIGH" | "MEDIUM";
  alert_type: "EXACT_SALT_DUPLICATE" | "PARTIAL_INGREDIENT_OVERLAP";
  new_brand: string;
  existing_brand: string;
  shared_salts: string;
  clinical_note: string;
}

export interface GenericAlternativeItem {
  brand_name: string;
  manufacturer?: string | null;
  pack_size_label?: string | null;
  unit_price_inr: number;
  estimated_monthly_savings_inr: number;
  is_jan_aushadhi: boolean;
}

export interface MedicationSavingsGroup {
  prescribed_brand: string;
  canonical_salt: string;
  match_confidence: number;
  multi_salt_warning?: string | null;
  prescribed_unit_price_inr?: number | null;
  alternatives: GenericAlternativeItem[];
}

export interface TelemetryBreakdown {
  preprocess_ms: number;
  ocr_ms: number;
  vlm_ms: number;
  salt_audit_ms: number;
  lab_audit_ms: number;
  total_ms: number;
}

export interface DocumentIngestResponse {
  document_id: string;
  profile_id: string;
  doc_type: DocType;
  file_name: string;
  pii_redacted_count: number;
  ocr_bboxes: OCRBBoxItem[];
  rapidfuzz_matches: RapidFuzzMatchItem[];
  extracted_medicines: ExtractedMedicineItem[];
  extracted_biomarkers: ExtractedBiomarkerItem[];
  low_confidence_items: ExtractedMedicineItem[];
  duplicate_alerts: DuplicateSaltAlert[];
  savings_analysis: MedicationSavingsGroup[];
  telemetry_ms: TelemetryBreakdown;
  extraction_engine?: string;
  extraction_notice?: string | null;
  disclaimer: string;
}

export interface ActiveMedicationOut {
  id: string;
  profile_id: string;
  brand_name: string;
  canonical_salt_key?: string | null;
  salt_display?: string | null;
  salt_count: number;
  morning_dose: number;
  afternoon_dose: number;
  night_dose: number;
  sos_only: boolean;
  food_timing: string;
  confidence_score: number;
  needs_verification: boolean;
  is_active: boolean;
  taken_today: boolean;
}

export interface MedicationAuditResponse {
  saved_medications: ActiveMedicationOut[];
  duplicate_alerts: DuplicateSaltAlert[];
  savings_analysis: MedicationSavingsGroup[];
  total_monthly_savings_inr: number;
  disclaimer: string;
}

export interface ScheduleCardItem {
  id: string;
  brand_name: string;
  salt_display?: string | null;
  dose_count: number;
  food_timing: string;
  needs_verification: boolean;
  taken_today: boolean;
  voice_text: string;
}

export interface ProfileScheduleResponse {
  profile_id: string;
  profile_name: string;
  language: SupportedLanguage;
  morning: ScheduleCardItem[];
  afternoon: ScheduleCardItem[];
  night: ScheduleCardItem[];
  sos: ScheduleCardItem[];
  full_routine_voice_text: string;
  disclaimer: string;
}

export interface BiomarkerPoint {
  report_date: string;
  observed_value: number;
  unit: string;
  ref_low?: number | null;
  ref_high?: number | null;
}

export interface BiomarkerTrendSeries {
  biomarker_code: string;
  biomarker_label: string;
  unit: string;
  ref_low?: number | null;
  ref_high?: number | null;
  latest_value: number;
  latest_date: string;
  status: "NORMAL" | "WATCHLIST_DRIFT" | "OUT_OF_RANGE";
  drift_direction?: "RISING" | "FALLING" | "STABLE" | null;
  pct_delta: number;
  clinical_summary: string;
  points: BiomarkerPoint[];
}

export interface ProfileTrendsResponse {
  profile_id: string;
  profile_name: string;
  series: BiomarkerTrendSeries[];
  disclaimer: string;
}

export interface FamilyProfile {
  id: string;
  user_id: string;
  full_name: string;
  relation: string;
  age?: number | null;
  preferred_language: SupportedLanguage;
  active_med_count: number;
  created_at: string;
}

export interface FamilyProfileCreatePayload {
  full_name: string;
  relation: "Self" | "Mother" | "Father" | "Spouse" | "Child";
  age?: number;
  preferred_language: SupportedLanguage;
}

export interface MedicineSearchOut {
  id: number;
  brand_name: string;
  manufacturer?: string | null;
  mrp_inr: number;
  pack_size_label?: string | null;
  unit_count: number;
  price_per_unit: number;
  canonical_salt_key: string;
  salt_display: string;
  salt_count: number;
  is_jan_aushadhi: boolean;
}

export interface LabObservationCreatePayload {
  biomarker_code: string;
  observed_value: number;
  unit?: string;
  ref_low?: number;
  ref_high?: number;
  report_date: string;
}

export interface SandboxCase {
  case_id: string;
  title: string;
  subtitle: string;
  doc_type: DocType;
  target_relation: string;
  description: string;
  preview_image_svg?: string | null;
  ocr_bboxes: OCRBBoxItem[];
  rapidfuzz_matches: RapidFuzzMatchItem[];
  extracted_medicines: ExtractedMedicineItem[];
  extracted_biomarkers: ExtractedBiomarkerItem[];
  duplicate_alerts: DuplicateSaltAlert[];
  savings_analysis: MedicationSavingsGroup[];
  total_monthly_savings_inr: number;
  lab_trends: BiomarkerTrendSeries[];
  telemetry_ms: TelemetryBreakdown;
}

export interface BillingOrderResponse {
  order_id: string;
  amount_paise: number;
  currency: string;
  key_id: string;
  plan_name: string;
}

export interface AuthUser {
  id: string;
  full_name: string;
  email?: string | null;
  phone_e164?: string | null;
  avatar_url?: string | null;
  auth_provider: string;
  is_active: boolean;
  is_phone_verified: boolean;
  needs_phone_onboarding: boolean;
  plan_tier: string;
  created_at: string;
}

export interface AuthTokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in_seconds: number;
  user: AuthUser;
  needs_phone_onboarding: boolean;
}

export interface AuthConfigResponse {
  google_client_id: string;
  google_oauth_enabled: boolean;
  sms_provider: string;
}

export interface SandboxGoogleUser {
  email: string;
  name: string;
  sub: string;
  picture?: string | null;
}

export interface CompletePhonePayload {
  phone_e164: string;
  otp_code?: string;
  sms_enabled: boolean;
  preferred_lang: SupportedLanguage;
  alert_duplicate_salt: boolean;
  alert_pill_reminders: boolean;
  alert_lab_drift: boolean;
}

export interface SystemIntegrationsOut {
  gemini_vision_configured: boolean;
  groq_vision_configured: boolean;
  openrouter_vision_configured: boolean;
  ollama_online: boolean;
  rapidocr_available: boolean;
  vision_model_gemini: string;
  vision_model_groq: string;
  sms_provider: string;
  fast2sms_configured: boolean;
  msg91_configured: boolean;
}

export interface SystemIntegrationsUpdate {
  gemini_api_key?: string;
  groq_api_key?: string;
  openrouter_api_key?: string;
  sms_provider?: "mock" | "fast2sms" | "msg91" | "twilio";
  fast2sms_api_key?: string;
  msg91_auth_key?: string;
}

export interface OTPRequestResponse {
  status: string;
  phone_masked: string;
  expires_in_seconds: number;
  sms_provider: string;
  dev_otp_hint?: string | null;
}

export interface NotificationItem {
  id: string;
  user_id: string;
  profile_id?: string | null;
  category: string;
  severity: "CRITICAL" | "WARNING" | "INFO";
  title: string;
  message: string;
  action_tab: "scan" | "routine" | "trends";
  is_read: boolean;
  sms_dispatched: boolean;
  created_at: string;
}

export interface NotificationFeedResponse {
  unread_count: number;
  items: NotificationItem[];
}

export interface NotificationPreferences {
  user_id: string;
  phone_e164?: string | null;
  sms_enabled: boolean;
  preferred_lang: SupportedLanguage;
  alert_duplicate_salt: boolean;
  alert_lab_drift: boolean;
  alert_pill_reminders: boolean;
  morning_time: string;
  afternoon_time: string;
  night_time: string;
  quiet_hours_start: string;
  quiet_hours_end: string;
  active_sms_provider: string;
}

export interface SMSDispatchLogItem {
  id: string;
  recipient_masked: string;
  provider: string;
  template_key: string;
  language: SupportedLanguage;
  message_body: string;
  status: "DELIVERED_SANDBOX" | "SENT" | "FAILED_FALLBACK";
  provider_message_id: string;
  error_detail?: string | null;
  created_at: string;
}
