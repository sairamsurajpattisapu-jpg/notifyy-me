import { useEffect, useState } from "react";
import { CheckCircle2, Cpu, KeyRound, RefreshCw, X } from "lucide-react";
import { ShimmerButton } from "@/components/shimmer-button";
import {
  fetchSystemIntegrations,
  updateSystemIntegrations,
} from "../api/client";
import type { SystemIntegrationsOut } from "../types/dawalens";

interface IntegrationsModalProps {
  onClose: () => void;
  hasPendingScanFile: boolean;
  onRerunScan?: () => void;
}

export function IntegrationsModal({
  onClose,
  hasPendingScanFile,
  onRerunScan,
}: IntegrationsModalProps) {
  const [status, setStatus] = useState<SystemIntegrationsOut | null>(null);
  const [geminiKey, setGeminiKey] = useState("");
  const [groqKey, setGroqKey] = useState("");
  const [smsProvider, setSmsProvider] = useState<
    "mock" | "fast2sms" | "msg91" | "twilio"
  >("mock");
  const [fast2smsKey, setFast2smsKey] = useState("");
  const [msg91Key, setMsg91Key] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);

  useEffect(() => {
    fetchSystemIntegrations()
      .then((res) => {
        setStatus(res);
        if (
          res.sms_provider === "mock" ||
          res.sms_provider === "fast2sms" ||
          res.sms_provider === "msg91" ||
          res.sms_provider === "twilio"
        ) {
          setSmsProvider(res.sms_provider);
        }
      })
      .catch(() => {});
  }, []);

  const handleSave = async (rerun: boolean) => {
    setSaving(true);
    setSavedBanner(false);
    try {
      const updated = await updateSystemIntegrations({
        gemini_api_key: geminiKey.trim() || undefined,
        groq_api_key: groqKey.trim() || undefined,
        sms_provider: smsProvider,
        fast2sms_api_key: fast2smsKey.trim() || undefined,
        msg91_auth_key: msg91Key.trim() || undefined,
      });
      setStatus(updated);
      setGeminiKey("");
      setGroqKey("");
      setSavedBanner(true);
      if (rerun && onRerunScan) {
        onClose();
        onRerunScan();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="integrations-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-sm"
    >
      <div className="clinical-card max-h-[90vh] w-full max-w-xl overflow-y-auto p-6">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
              <Cpu className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="integrations-title"
                className="text-lg font-extrabold text-slate-900"
              >
                Vision AI &amp; SMS Gateway Integrations
              </h2>
              <p className="text-xs text-slate-500">
                Hot-reloads into <code>backend/.env</code> without restarting
                FastAPI
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Live Status Badges */}
        {status && (
          <div className="mt-4 flex flex-wrap gap-2 text-[11px] font-bold">
            <span
              className={`rounded-full px-2.5 py-1 ${
                status.gemini_vision_configured
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-slate-100 text-slate-600"
              }`}
            >
              Gemini 2.5 Flash:{" "}
              {status.gemini_vision_configured ? "Connected" : "Unset"}
            </span>
            <span
              className={`rounded-full px-2.5 py-1 ${
                status.groq_vision_configured
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-slate-100 text-slate-600"
              }`}
            >
              Groq Llama-4 Vision:{" "}
              {status.groq_vision_configured ? "Connected" : "Unset"}
            </span>
            <span
              className={`rounded-full px-2.5 py-1 ${
                status.ollama_online
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-slate-100 text-slate-600"
              }`}
            >
              Ollama Local: {status.ollama_online ? "Online" : "Offline"}
            </span>
            <span
              className={`rounded-full px-2.5 py-1 ${
                status.rapidocr_available
                  ? "bg-teal-100 text-teal-800"
                  : "bg-slate-100 text-slate-600"
              }`}
            >
              RapidOCR CPU: {status.rapidocr_available ? "Ready" : "Unavailable"}
            </span>
          </div>
        )}

        <div className="mt-4 space-y-4">
          <div className="rounded-xl border border-teal-200 bg-teal-50/60 p-3.5 text-xs text-teal-950">
            <strong>For Cursive Indian Doctor Handwriting:</strong> Paste a free{" "}
            <strong>Google AI Studio (Gemini)</strong> or{" "}
            <strong>Groq</strong> API key below. The multimodal engine will
            transcribe handwritten medicines, infer chemical salts, and draw
            per-line bounding boxes.
          </div>

          <label className="block">
            <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-600">
              <KeyRound className="h-3.5 w-3.5 text-teal-700" />
              <span>GEMINI_API_KEY (gemini-2.5-flash)</span>
            </span>
            <input
              type="password"
              placeholder="AIzaSy..."
              value={geminiKey}
              onChange={(e) => setGeminiKey(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono"
            />
          </label>

          <label className="block">
            <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-600">
              <KeyRound className="h-3.5 w-3.5 text-teal-700" />
              <span>GROQ_API_KEY (Llama-4 Scout Vision)</span>
            </span>
            <input
              type="password"
              placeholder="gsk_..."
              value={groqKey}
              onChange={(e) => setGroqKey(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono"
            />
          </label>

          <div className="grid gap-3 border-t border-slate-200 pt-4 sm:grid-cols-2">
            <label className="block">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                SMS Provider
              </span>
              <select
                value={smsProvider}
                onChange={(e) =>
                  setSmsProvider(
                    e.target.value as "mock" | "fast2sms" | "msg91" | "twilio"
                  )
                }
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold"
              >
                <option value="mock">Built-in Clinical Outbox</option>
                <option value="fast2sms">Fast2SMS (India DLT)</option>
                <option value="msg91">MSG91 (India DLT)</option>
                <option value="twilio">Twilio</option>
              </select>
            </label>

            {smsProvider === "fast2sms" && (
              <label className="block">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  FAST2SMS_API_KEY
                </span>
                <input
                  type="password"
                  value={fast2smsKey}
                  onChange={(e) => setFast2smsKey(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </label>
            )}

            {smsProvider === "msg91" && (
              <label className="block">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  MSG91_AUTH_KEY
                </span>
                <input
                  type="password"
                  value={msg91Key}
                  onChange={(e) => setMsg91Key(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </label>
            )}
          </div>
        </div>

        {savedBanner && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-900">
            <CheckCircle2 className="h-4 w-4 text-emerald-700" />
            <span>Integrations updated live!</span>
          </div>
        )}

        <div className="mt-5 flex flex-wrap justify-end gap-2.5 border-t border-slate-200 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-700"
          >
            Close
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave(false)}
            className="rounded-xl bg-slate-900 px-4 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-60"
          >
            {saving ? "Saving..." : "Save Keys"}
          </button>
          {hasPendingScanFile && onRerunScan && (
            <ShimmerButton
              type="button"
              disabled={saving}
              onClick={() => handleSave(true)}
            >
              <RefreshCw className="h-4 w-4" />
              <span>Save &amp; Re-Run Scan</span>
            </ShimmerButton>
          )}
        </div>
      </div>
    </div>
  );
}
