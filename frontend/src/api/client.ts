import type {
  ActiveMedicationOut,
  AuthConfigResponse,
  AuthTokenResponse,
  AuthUser,
  BillingOrderResponse,
  CompletePhonePayload,
  DocType,
  DocumentIngestResponse,
  ExtractedMedicineItem,
  FamilyProfile,
  FamilyProfileCreatePayload,
  LabObservationCreatePayload,
  MedicationAuditResponse,
  MedicineSearchOut,
  NotificationFeedResponse,
  NotificationItem,
  NotificationPreferences,
  OTPRequestResponse,
  ProfileScheduleResponse,
  ProfileTrendsResponse,
  SandboxCase,
  SandboxGoogleUser,
  SMSDispatchLogItem,
  SupportedLanguage,
  SystemIntegrationsOut,
  SystemIntegrationsUpdate,
} from "../types/dawalens";

const _env = (import.meta as unknown as { env?: Record<string, string> }).env;
const API_BASE = (_env?.VITE_API_URL || _env?.VITE_API_BASE_URL || "").replace(
  /\/+$/,
  ""
);

const ACCESS_KEY = "dawalens_access_token";
const REFRESH_KEY = "dawalens_refresh_token";

let onUnauthorizedCallback: (() => void) | null = null;
let refreshInFlight: Promise<string | null> | null = null;

export function setOnUnauthorized(cb: (() => void) | null): void {
  onUnauthorizedCallback = cb;
}

export function getStoredAccessToken(): string | null {
  return localStorage.getItem(ACCESS_KEY);
}

export function setStoredTokens(access: string, refresh: string): void {
  localStorage.setItem(ACCESS_KEY, access);
  localStorage.setItem(REFRESH_KEY, refresh);
}

export function clearStoredTokens(): void {
  localStorage.removeItem(ACCESS_KEY);
  localStorage.removeItem(REFRESH_KEY);
}

async function tryRefreshAccessToken(): Promise<string | null> {
  const refresh = localStorage.getItem(REFRESH_KEY);
  if (!refresh) return null;

  if (!refreshInFlight) {
    refreshInFlight = fetch(`${API_BASE}/api/v1/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: refresh }),
    })
      .then(async (res) => {
        if (!res.ok) {
          clearStoredTokens();
          return null;
        }
        const data = (await res.json()) as AuthTokenResponse;
        setStoredTokens(data.access_token, data.refresh_token);
        return data.access_token;
      })
      .catch(() => null)
      .finally(() => {
        refreshInFlight = null;
      });
  }
  return refreshInFlight;
}

async function authFetch(
  path: string,
  init: RequestInit = {},
  allowRetry = true
): Promise<Response> {
  const token = getStoredAccessToken();
  const headers = new Headers(init.headers || {});
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });

  if (res.status === 401 && allowRetry && !path.startsWith("/api/v1/auth/")) {
    const newAccess = await tryRefreshAccessToken();
    if (newAccess) {
      const retryHeaders = new Headers(init.headers || {});
      retryHeaders.set("Authorization", `Bearer ${newAccess}`);
      return fetch(`${API_BASE}${path}`, { ...init, headers: retryHeaders });
    }
    clearStoredTokens();
    onUnauthorizedCallback?.();
  }
  return res;
}

async function apiJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await authFetch(path, init);
  if (!res.ok) {
    const detail = await res.text();
    throw new Error(detail || `HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

// --- Auth ---
export async function loginWithPassword(
  identifier: string,
  password: string
): Promise<AuthTokenResponse> {
  const res = await apiJson<AuthTokenResponse>("/api/v1/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identifier, password }),
  });
  setStoredTokens(res.access_token, res.refresh_token);
  return res;
}

export async function fetchAuthConfig(): Promise<AuthConfigResponse> {
  return apiJson<AuthConfigResponse>("/api/v1/auth/config");
}

export async function loginWithGoogle(payload: {
  id_token?: string;
  sandbox_google_user?: SandboxGoogleUser;
}): Promise<AuthTokenResponse> {
  const res = await apiJson<AuthTokenResponse>("/api/v1/auth/google", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  setStoredTokens(res.access_token, res.refresh_token);
  return res;
}

export async function completePhoneOnboarding(
  payload: CompletePhonePayload
): Promise<AuthUser> {
  return apiJson<AuthUser>("/api/v1/auth/complete-phone", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function registerAccount(payload: {
  full_name: string;
  email: string;
  phone_e164: string;
  password: string;
}): Promise<AuthTokenResponse> {
  const res = await apiJson<AuthTokenResponse>("/api/v1/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  setStoredTokens(res.access_token, res.refresh_token);
  return res;
}

export async function requestOtp(
  phone_e164: string
): Promise<OTPRequestResponse> {
  return apiJson<OTPRequestResponse>("/api/v1/auth/otp/request", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ phone_e164, purpose: "LOGIN" }),
  });
}

export async function verifyOtp(
  phone_e164: string,
  code: string,
  full_name?: string
): Promise<AuthTokenResponse> {
  const res = await apiJson<AuthTokenResponse>("/api/v1/auth/otp/verify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ phone_e164, code, full_name }),
  });
  setStoredTokens(res.access_token, res.refresh_token);
  return res;
}

export async function loginDemoSession(): Promise<AuthTokenResponse> {
  const res = await apiJson<AuthTokenResponse>("/api/v1/auth/demo-session", {
    method: "POST",
  });
  setStoredTokens(res.access_token, res.refresh_token);
  return res;
}

export async function fetchMe(): Promise<AuthUser> {
  return apiJson<AuthUser>("/api/v1/auth/me");
}

export async function logoutAccount(): Promise<void> {
  const refresh = localStorage.getItem(REFRESH_KEY);
  clearStoredTokens();
  if (refresh) {
    await fetch(`${API_BASE}/api/v1/auth/logout`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: refresh }),
    }).catch(() => {});
  }
}

// --- Profiles & Clinical ---
export async function fetchProfiles(): Promise<FamilyProfile[]> {
  return apiJson<FamilyProfile[]>("/api/v1/profiles");
}

export async function createProfile(
  payload: FamilyProfileCreatePayload
): Promise<FamilyProfile> {
  return apiJson<FamilyProfile>("/api/v1/profiles", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function updateProfileLanguage(
  profileId: string,
  preferred_language: SupportedLanguage
): Promise<FamilyProfile> {
  return apiJson<FamilyProfile>(`/api/v1/profiles/${profileId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ preferred_language }),
  });
}

export async function fetchProfileSchedule(
  profileId: string,
  lang: SupportedLanguage
): Promise<ProfileScheduleResponse> {
  return apiJson<ProfileScheduleResponse>(
    `/api/v1/profiles/${profileId}/schedule?lang=${lang}`
  );
}

export async function fetchProfileTrends(
  profileId: string
): Promise<ProfileTrendsResponse> {
  return apiJson<ProfileTrendsResponse>(`/api/v1/profiles/${profileId}/trends`);
}

export async function addLabObservation(
  profileId: string,
  payload: LabObservationCreatePayload
): Promise<ProfileTrendsResponse> {
  return apiJson<ProfileTrendsResponse>(
    `/api/v1/profiles/${profileId}/observations`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
}

export function getDoctorBriefUrl(profileId: string): string {
  return `${API_BASE}/api/v1/profiles/${profileId}/doctor-brief`;
}

export async function downloadDoctorBriefPdf(
  profileId: string,
  profileName: string
): Promise<void> {
  const res = await authFetch(`/api/v1/profiles/${profileId}/doctor-brief`);
  if (!res.ok) {
    throw new Error(`PDF export failed (HTTP ${res.status})`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `NotifyyMe_Doctor_Brief_${profileName.replace(/\s+/g, "_")}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function searchMedicines(
  query: string,
  limit = 12
): Promise<MedicineSearchOut[]> {
  return apiJson<MedicineSearchOut[]>(
    `/api/v1/medicines/search?q=${encodeURIComponent(query)}&limit=${limit}`
  );
}

export async function toggleMedicationTaken(
  medId: string
): Promise<ActiveMedicationOut> {
  return apiJson<ActiveMedicationOut>(
    `/api/v1/medications/${medId}/toggle-taken`,
    { method: "PATCH" }
  );
}

export async function deleteMedication(medId: string): Promise<void> {
  await apiJson(`/api/v1/medications/${medId}`, { method: "DELETE" });
}

export async function fetchSandboxCases(): Promise<SandboxCase[]> {
  return apiJson<SandboxCase[]>("/api/v1/sandbox/cases");
}

export async function auditMedications(
  profile_id: string,
  medicines: ExtractedMedicineItem[],
  document_id?: string
): Promise<MedicationAuditResponse> {
  return apiJson<MedicationAuditResponse>("/api/v1/medications/audit", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ profile_id, document_id, medicines }),
  });
}

export async function createProOrder(): Promise<BillingOrderResponse> {
  return apiJson<BillingOrderResponse>("/api/v1/billing/create-order", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ plan_tier: "PRO" }),
  });
}

// --- Notifications & SMS ---
export async function fetchNotifications(): Promise<NotificationFeedResponse> {
  return apiJson<NotificationFeedResponse>("/api/v1/notifications");
}

export async function markNotificationRead(
  notificationId: string
): Promise<NotificationItem> {
  return apiJson<NotificationItem>(
    `/api/v1/notifications/${notificationId}/read`,
    { method: "PATCH" }
  );
}

export async function markAllNotificationsRead(): Promise<void> {
  await apiJson("/api/v1/notifications/read-all", { method: "POST" });
}

export async function fetchNotificationPreferences(): Promise<NotificationPreferences> {
  return apiJson<NotificationPreferences>("/api/v1/notifications/preferences");
}

export async function updateNotificationPreferences(
  payload: Partial<NotificationPreferences>
): Promise<NotificationPreferences> {
  return apiJson<NotificationPreferences>("/api/v1/notifications/preferences", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function sendTestSms(
  profileId?: string,
  templateKey: "PILL_REMINDER" | "DUPLICATE_SALT_ALERT" = "PILL_REMINDER"
): Promise<NotificationItem> {
  return apiJson<NotificationItem>("/api/v1/notifications/test-sms", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      profile_id: profileId,
      template_key: templateKey,
    }),
  });
}

export async function fetchSmsOutbox(): Promise<SMSDispatchLogItem[]> {
  return apiJson<SMSDispatchLogItem[]>("/api/v1/notifications/sms-outbox");
}

export async function fetchSystemIntegrations(): Promise<SystemIntegrationsOut> {
  return apiJson<SystemIntegrationsOut>("/api/v1/system/integrations");
}

export async function updateSystemIntegrations(
  payload: SystemIntegrationsUpdate
): Promise<SystemIntegrationsOut> {
  return apiJson<SystemIntegrationsOut>("/api/v1/system/integrations", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function synthesizeNeuralTTS(
  text: string,
  lang: SupportedLanguage
): Promise<Blob | null> {
  try {
    const res = await fetch(`${API_BASE}/api/v1/tts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, lang }),
    });
    if (res.status === 200 && res.headers.get("content-type")?.includes("audio")) {
      return await res.blob();
    }
    return null;
  } catch {
    return null;
  }
}

export interface IngestStageEvent {
  stage: string;
  status: string;
  message: string;
}

export async function ingestDocumentStream(
  file: File,
  profileId: string,
  docType: DocType,
  onStage: (evt: IngestStageEvent) => void
): Promise<DocumentIngestResponse> {
  const form = new FormData();
  form.append("file", file);
  form.append("profile_id", profileId);
  form.append("doc_type", docType);

  const response = await authFetch("/api/v1/documents/ingest", {
    method: "POST",
    body: form,
  });

  if (!response.ok || !response.body) {
    throw new Error(await response.text());
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let finalPayload: DocumentIngestResponse | null = null;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const blocks = buffer.split("\n\n");
    buffer = blocks.pop() || "";

    for (const block of blocks) {
      let eventName = "message";
      let dataStr = "";
      for (const line of block.split("\n")) {
        if (line.startsWith("event:")) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith("data:")) {
          dataStr += line.slice(5).trim();
        }
      }
      if (!dataStr) continue;
      const parsed = JSON.parse(dataStr);
      if (eventName === "stage_update") {
        onStage(parsed as IngestStageEvent);
      } else if (eventName === "complete") {
        finalPayload = parsed as DocumentIngestResponse;
      }
    }
  }

  if (!finalPayload) {
    throw new Error("Ingestion stream ended without a completion payload.");
  }
  return finalPayload;
}
