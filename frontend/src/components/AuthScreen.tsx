import { useState } from "react";
import { GoogleLogin } from "@react-oauth/google";
import { AnimatePresence, motion } from "motion/react";
import {
  CheckCircle2,
  FlaskConical,
  KeyRound,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  User as UserIcon,
  X,
} from "lucide-react";
import { requestOtp } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { SafetyDisclaimer } from "./SafetyDisclaimer";

type AuthMode = "SIGN_IN" | "REGISTER" | "OTP";

function GoogleLogoSvg() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

export function AuthScreen() {
  const {
    authConfig,
    login,
    register,
    verifyOtpLogin,
    loginGoogle,
    enterDemoSession,
  } = useAuth();
  const [mode, setMode] = useState<AuthMode>("SIGN_IN");

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [regPhoneDigits, setRegPhoneDigits] = useState("");
  const [password, setPassword] = useState("");

  const [otpPhone, setOtpPhone] = useState("+91");
  const [otpCode, setOtpCode] = useState("");
  const [otpSentHint, setOtpSentHint] = useState<string | null>(null);
  const [otpRequested, setOtpRequested] = useState(false);

  const [googleChooserOpen, setGoogleChooserOpen] = useState(false);
  const [sandboxName, setSandboxName] = useState("Suraj Pattisapu");
  const [sandboxEmail, setSandboxEmail] = useState("suraj.pattisapu@gmail.com");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      if (mode === "SIGN_IN") {
        await login(email.trim(), password);
      } else {
        if (!/^[6-9]\d{9}$/.test(regPhoneDigits)) {
          setError("Please enter a valid 10-digit Indian mobile number (+91).");
          setSubmitting(false);
          return;
        }
        await register({
          full_name: fullName.trim(),
          email: email.trim(),
          phone_e164: `+91${regPhoneDigits}`,
          password,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestOtp = async () => {
    setSubmitting(true);
    setError(null);
    setOtpSentHint(null);
    try {
      const res = await requestOtp(otpPhone);
      setOtpRequested(true);
      if (res.dev_otp_hint) {
        setOtpSentHint(
          `Sandbox Outbox OTP for ${res.phone_masked}: ${res.dev_otp_hint}`
        );
      } else {
        setOtpSentHint(`OTP dispatched to ${res.phone_masked}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send OTP");
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await verifyOtpLogin(otpPhone, otpCode);
    } catch (err) {
      setError(err instanceof Error ? err.message : "OTP verification failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSandboxGoogleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sandboxEmail.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      await loginGoogle({
        sandbox_google_user: {
          sub: `sandbox_google_${sandboxEmail.trim().toLowerCase()}`,
          email: sandboxEmail.trim().toLowerCase(),
          name: sandboxName.trim() || sandboxEmail.split("@")[0],
          picture: null,
        },
      });
      setGoogleChooserOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Google Sign-In failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemo = async () => {
    setSubmitting(true);
    setError(null);
    try {
      await enterDemoSession();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Demo login failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col justify-between px-4 py-8 sm:px-6">
      <div className="mx-auto grid w-full max-w-5xl flex-1 items-center gap-8 lg:grid-cols-12">
        {/* Left Studio Value Showcase */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-6 lg:col-span-6"
        >
          <div className="inline-flex items-center gap-2.5 rounded-full border border-teal-200/80 bg-white/90 px-3.5 py-1.5 shadow-sm">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-teal-700 text-white">
              <ShieldCheck className="h-3.5 w-3.5" />
            </span>
            <span className="text-xs font-bold tracking-wide text-teal-900">
              Notifyy Me Clinical AI • Zero Hardware
            </span>
          </div>

          <h1 className="text-3xl font-extrabold leading-[1.15] text-slate-950 sm:text-4xl">
            Medication Safety &amp; Lab Intelligence for Every Indian Family
          </h1>

          <p className="max-w-lg text-base leading-relaxed text-slate-600">
            Catch cross-doctor duplicate chemical salts, unlock exact-salt
            Jan Aushadhi rupee savings, and spot silent lab drift before
            diagnostic thresholds are crossed.
          </p>

          <div className="flex flex-wrap gap-2.5">
            {[
              "250k+ Indian Salt Index",
              "Cross-Doctor Duplicate Guard",
              "DPDP Encrypted",
            ].map((pill) => (
              <span
                key={pill}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white/90 px-3 py-1.5 text-xs font-bold text-slate-700 shadow-sm"
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-teal-700" />
                <span>{pill}</span>
              </span>
            ))}
          </div>
        </motion.div>

        {/* Right Main Auth Card */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.05 }}
          className="clinical-card p-6 sm:p-8 lg:col-span-6"
        >
          {/* Continue with Google */}
          <div>
            {authConfig.google_oauth_enabled && authConfig.google_client_id ? (
              <div className="flex justify-center">
                <GoogleLogin
                  onSuccess={async (cred) => {
                    if (cred.credential) {
                      await loginGoogle({ id_token: cred.credential });
                    }
                  }}
                  onError={() => setError("Google Sign-In failed")}
                  text="continue_with"
                  shape="pill"
                  width="380"
                />
              </div>
            ) : (
              <button
                type="button"
                disabled={submitting}
                onClick={() => setGoogleChooserOpen(true)}
                className="flex min-h-[46px] w-full items-center justify-center gap-2.5 rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-800 shadow-sm transition-all hover:-translate-y-0.5 hover:border-slate-400 hover:shadow disabled:opacity-60"
              >
                <GoogleLogoSvg />
                <span>Continue with Google</span>
              </button>
            )}
          </div>

          <div className="my-5 flex items-center gap-3 text-[11px] font-bold uppercase tracking-wider text-slate-400">
            <span className="h-px flex-1 bg-slate-200" />
            <span>or continue with email / +91 mobile</span>
            <span className="h-px flex-1 bg-slate-200" />
          </div>

          {/* Mode Switcher */}
          <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1">
            {(
              [
                { id: "SIGN_IN", label: "Sign In" },
                { id: "REGISTER", label: "Create Account" },
                { id: "OTP", label: "+91 OTP" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setMode(t.id);
                  setError(null);
                }}
                className={`min-h-[38px] rounded-lg text-xs font-bold transition-all ${
                  mode === t.id
                    ? "bg-white text-teal-800 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <AnimatePresence mode="wait">
            {mode !== "OTP" ? (
              <motion.form
                key={mode}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.18 }}
                onSubmit={handlePasswordSubmit}
                className="mt-4 space-y-3"
              >
                {mode === "REGISTER" && (
                  <div className="relative">
                    <UserIcon className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-slate-400" />
                    <input
                      type="text"
                      required
                      placeholder="Full Name (e.g., Aarav Sharma)"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pl-10 pr-3 text-sm font-medium focus:border-teal-600 focus:bg-white focus:outline-none"
                    />
                  </div>
                )}

                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    required
                    placeholder={
                      mode === "SIGN_IN"
                        ? "Email or +91 phone"
                        : "Email address"
                    }
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pl-10 pr-3 text-sm font-medium focus:border-teal-600 focus:bg-white focus:outline-none"
                  />
                </div>

                {mode === "REGISTER" && (
                  <div>
                    <div className="flex items-center overflow-hidden rounded-xl border border-slate-300 bg-slate-50 focus-within:border-teal-600 focus-within:bg-white">
                      <span className="flex items-center gap-1 border-r border-slate-200 bg-slate-100 px-2.5 py-2.5 text-xs font-extrabold text-slate-700">
                        <span>🇮🇳</span>
                        <span>+91</span>
                      </span>
                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        required
                        placeholder="10-digit Mobile Number"
                        value={regPhoneDigits}
                        onChange={(e) =>
                          setRegPhoneDigits(
                            e.target.value.replace(/\D/g, "").slice(0, 10)
                          )
                        }
                        className="w-full bg-transparent px-3 py-2.5 text-sm font-bold tabular-nums focus:outline-none"
                      />
                    </div>
                    <p className="mt-1 text-[11px] font-medium text-slate-500">
                      Required for duplicate-salt safety SMS &amp; daily pill
                      reminders
                    </p>
                  </div>
                )}

                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-slate-400" />
                  <input
                    type="password"
                    required
                    minLength={mode === "REGISTER" ? 8 : 1}
                    placeholder={
                      mode === "REGISTER"
                        ? "Password (min 8 characters)"
                        : "Password"
                    }
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pl-10 pr-3 text-sm font-medium focus:border-teal-600 focus:bg-white focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[44px] w-full rounded-xl bg-slate-950 text-sm font-bold text-white transition-colors hover:bg-slate-800 disabled:opacity-60"
                >
                  {submitting
                    ? "Authenticating..."
                    : mode === "SIGN_IN"
                    ? "Sign In"
                    : "Create Family Account"}
                </button>
              </motion.form>
            ) : (
              <motion.form
                key="OTP"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.18 }}
                onSubmit={handleVerifyOtp}
                className="mt-4 space-y-3"
              >
                <div className="relative">
                  <Phone className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-slate-400" />
                  <input
                    type="tel"
                    required
                    placeholder="+919876543210"
                    value={otpPhone}
                    onChange={(e) => setOtpPhone(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pl-10 pr-3 text-sm font-medium tabular-nums focus:border-teal-600 focus:bg-white focus:outline-none"
                  />
                </div>

                {!otpRequested ? (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleRequestOtp}
                    className="min-h-[44px] w-full rounded-xl bg-slate-950 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-60"
                  >
                    {submitting ? "Sending OTP..." : "Send 6-Digit OTP"}
                  </button>
                ) : (
                  <>
                    <div className="relative">
                      <KeyRound className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-slate-400" />
                      <input
                        type="text"
                        required
                        placeholder="Enter 6-digit OTP"
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pl-10 pr-3 text-sm font-bold tracking-widest tabular-nums focus:border-teal-600 focus:bg-white focus:outline-none"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="min-h-[44px] w-full rounded-xl bg-teal-700 text-sm font-bold text-white hover:bg-teal-800 disabled:opacity-60"
                    >
                      {submitting ? "Verifying..." : "Verify OTP & Sign In"}
                    </button>
                  </>
                )}

                {otpSentHint && (
                  <div className="rounded-xl border border-teal-200 bg-teal-50 px-3 py-2 text-xs font-bold text-teal-900">
                    {otpSentHint}
                  </div>
                )}
              </motion.form>
            )}
          </AnimatePresence>

          {error && (
            <p className="mt-3 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-800">
              {error}
            </p>
          )}

          {/* Subtle Tinkering Lab Quick-Entry at Bottom */}
          <div className="mt-5 border-t border-slate-100 pt-4">
            <button
              type="button"
              disabled={submitting}
              onClick={handleDemo}
              className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-teal-200 bg-teal-50/70 px-4 text-xs font-bold text-teal-900 transition-colors hover:bg-teal-100 disabled:opacity-60"
            >
              <FlaskConical className="h-4 w-4 text-teal-700" />
              <span>Instant Tinkering Lab Demo (Sharma Family)</span>
            </button>
          </div>
        </motion.div>
      </div>

      {/* Local Dev Google Account Chooser Modal */}
      {googleChooserOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-sm"
        >
          <div className="clinical-card w-full max-w-sm p-6">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <GoogleLogoSvg />
                <h2 className="text-base font-extrabold text-slate-900">
                  Google Account Sandbox
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setGoogleChooserOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-2 text-xs text-slate-500">
              <code>GOOGLE_CLIENT_ID</code> is unset in <code>.env</code>. Sign
              in with any test Google profile to test Google OAuth +{" "}
              <code>+91</code> Phone Onboarding.
            </p>

            <form onSubmit={handleSandboxGoogleLogin} className="mt-4 space-y-3">
              <label className="block">
                <span className="text-xs font-bold text-slate-700">
                  Google Name
                </span>
                <input
                  type="text"
                  required
                  value={sandboxName}
                  onChange={(e) => setSandboxName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
                />
              </label>
              <label className="block">
                <span className="text-xs font-bold text-slate-700">
                  Gmail Address
                </span>
                <input
                  type="email"
                  required
                  value={sandboxEmail}
                  onChange={(e) => setSandboxEmail(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
                />
              </label>
              <button
                type="submit"
                disabled={submitting}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-slate-900 text-sm font-bold text-white hover:bg-slate-800"
              >
                <GoogleLogoSvg />
                <span>
                  {submitting ? "Signing in..." : "Continue with this Account"}
                </span>
              </button>
            </form>
          </div>
        </div>
      )}

      <SafetyDisclaimer />
    </div>
  );
}
