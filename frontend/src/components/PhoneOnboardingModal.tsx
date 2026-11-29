import { useState } from "react";
import { CheckCircle2, KeyRound, Phone, ShieldCheck, Sparkles, X } from "lucide-react";
import { ShimmerButton } from "@/components/shimmer-button";
import { requestOtp } from "../api/client";
import { useAuth } from "../context/AuthContext";
import type { SupportedLanguage } from "../types/dawalens";

interface PhoneOnboardingModalProps {
  canDismiss?: boolean;
  onClose?: () => void;
  onCompleted: () => void;
}

export function PhoneOnboardingModal({
  canDismiss = false,
  onClose,
  onCompleted,
}: PhoneOnboardingModalProps) {
  const { user, completePhone } = useAuth();
  const [digits, setDigits] = useState(
    user?.phone_e164?.replace(/^\+91/, "") || ""
  );
  const [otpRequested, setOtpRequested] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [otpHint, setOtpHint] = useState<string | null>(null);
  const [smsEnabled, setSmsEnabled] = useState(true);
  const [lang, setLang] = useState<SupportedLanguage>("en");
  const [alertSalt, setAlertSalt] = useState(true);
  const [alertReminders, setAlertReminders] = useState(true);
  const [alertDrift, setAlertDrift] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!user) return null;

  const isValid10 = /^[6-9]\d{9}$/.test(digits);
  const fullPhone = `+91${digits}`;

  const handleSendOtp = async () => {
    if (!isValid10) {
      setError("Please enter a valid 10-digit Indian mobile number (+91).");
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const res = await requestOtp(fullPhone);
      setOtpRequested(true);
      if (res.dev_otp_hint) {
        setOtpHint(`Sandbox OTP: ${res.dev_otp_hint}`);
      } else {
        setOtpHint(`OTP sent to ${res.phone_masked}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send OTP");
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValid10) {
      setError("Please enter a valid 10-digit Indian mobile number (+91).");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await completePhone({
        phone_e164: fullPhone,
        otp_code: otpCode.trim() || undefined,
        sms_enabled: smsEnabled,
        preferred_lang: lang,
        alert_duplicate_salt: alertSalt,
        alert_pill_reminders: alertReminders,
        alert_lab_drift: alertDrift,
      });
      onCompleted();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not link mobile number"
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="phone-onboard-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
    >
      <div className="clinical-card w-full max-w-lg p-6">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="flex items-center gap-3">
            {user.avatar_url ? (
              <img
                src={user.avatar_url}
                alt={user.full_name}
                className="h-11 w-11 rounded-full border border-slate-200 object-cover"
              />
            ) : (
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-teal-700 text-sm font-bold text-white">
                {user.full_name.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div>
              <h2
                id="phone-onboard-title"
                className="text-lg font-extrabold text-slate-900"
              >
                Link Your +91 Mobile Number for Notifyy Me Safety Alerts
              </h2>
              <p className="text-xs font-medium text-slate-500">
                {user.full_name} • {user.email || "Google Account"}
              </p>
            </div>
          </div>

          {canDismiss && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
              Indian Mobile Number (+91)
            </label>
            <div className="mt-1.5 flex items-center overflow-hidden rounded-xl border border-slate-300 bg-slate-50 focus-within:border-teal-600 focus-within:bg-white focus-within:ring-2 focus-within:ring-teal-500/20">
              <span className="flex items-center gap-1.5 border-r border-slate-200 bg-slate-100 px-3 py-2.5 text-sm font-extrabold text-slate-700">
                <span>🇮🇳</span>
                <span>+91</span>
              </span>
              <input
                type="tel"
                inputMode="numeric"
                maxLength={10}
                required
                placeholder="9876543210"
                value={digits}
                onChange={(e) =>
                  setDigits(e.target.value.replace(/\D/g, "").slice(0, 10))
                }
                className="w-full bg-transparent px-3 py-2.5 text-base font-bold tracking-wider text-slate-900 tabular-nums focus:outline-none"
              />
              <button
                type="button"
                disabled={saving || !isValid10}
                onClick={handleSendOtp}
                className="mr-1.5 shrink-0 rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-bold text-teal-800 hover:bg-teal-100 disabled:opacity-50"
              >
                Send OTP
              </button>
            </div>
            <p className="mt-1 text-[11px] font-medium text-slate-500">
              Used for cross-doctor duplicate salt SMS alerts &amp; daily elder
              pill reminders.
            </p>
          </div>

          {otpRequested && (
            <div className="space-y-2 rounded-xl border border-teal-200 bg-teal-50/70 p-3">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-bold text-teal-900">
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>Optional OTP Verification</span>
                </span>
                {otpHint && (
                  <span className="rounded bg-white px-2 py-0.5 font-mono text-[11px] font-extrabold text-teal-800">
                    {otpHint}
                  </span>
                )}
              </div>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                placeholder="Enter 6-digit OTP to mark Verified"
                value={otpCode}
                onChange={(e) =>
                  setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                }
                className="w-full rounded-lg border border-teal-300 bg-white px-3 py-2 text-sm font-bold tracking-widest tabular-nums focus:outline-none"
              />
            </div>
          )}

          {/* Alert Toggles & Language */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs font-semibold">
              <label className="flex items-center justify-between">
                <span>Duplicate Salt Alerts</span>
                <input
                  type="checkbox"
                  checked={alertSalt}
                  onChange={(e) => setAlertSalt(e.target.checked)}
                  className="h-4 w-4 accent-teal-700"
                />
              </label>
              <label className="flex items-center justify-between">
                <span>Daily Pill Reminders</span>
                <input
                  type="checkbox"
                  checked={alertReminders}
                  onChange={(e) => setAlertReminders(e.target.checked)}
                  className="h-4 w-4 accent-teal-700"
                />
              </label>
              <label className="flex items-center justify-between">
                <span>Lab Drift Warnings</span>
                <input
                  type="checkbox"
                  checked={alertDrift}
                  onChange={(e) => setAlertDrift(e.target.checked)}
                  className="h-4 w-4 accent-teal-700"
                />
              </label>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              <label className="block">
                <span className="text-xs font-bold text-slate-700">
                  SMS Alert Language
                </span>
                <select
                  value={lang}
                  onChange={(e) => setLang(e.target.value as SupportedLanguage)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold"
                >
                  <option value="en">English</option>
                  <option value="hi">हिन्दी (Hindi)</option>
                  <option value="te">తెలుగు (Telugu)</option>
                </select>
              </label>
              <label className="mt-2 flex items-center justify-between text-xs font-bold text-slate-700">
                <span className="flex items-center gap-1">
                  <Phone className="h-3.5 w-3.5 text-teal-700" />
                  <span>Enable SMS</span>
                </span>
                <input
                  type="checkbox"
                  checked={smsEnabled}
                  onChange={(e) => setSmsEnabled(e.target.checked)}
                  className="h-4 w-4 accent-teal-700"
                />
              </label>
            </div>
          </div>

          {error && (
            <p className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-800">
              {error}
            </p>
          )}

          <ShimmerButton
            type="submit"
            disabled={saving || !isValid10}
            className="w-full py-3 text-sm"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>
              {saving
                ? "Linking Mobile..."
                : "Save Mobile & Enable SMS Alerts"}
            </span>
          </ShimmerButton>

          <div className="flex items-center justify-center gap-1.5 text-[11px] font-medium text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-teal-600" />
            <span>DPDP Act aligned • Masked in logs (+91-98XXXX3210)</span>
            <Sparkles className="h-3.5 w-3.5 text-amber-500" />
          </div>
        </form>
      </div>
    </div>
  );
}
