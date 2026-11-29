import { useState } from "react";
import { motion } from "motion/react";
import { Cpu, Eye, X } from "lucide-react";
import type {
  ExtractedBiomarkerItem,
  ExtractedMedicineItem,
  MedicationSavingsGroup,
  OCRBBoxItem,
  RapidFuzzMatchItem,
  TelemetryBreakdown,
} from "../types/dawalens";

interface LiveAuditDrawerProps {
  open: boolean;
  onClose: () => void;
  previewImageUrl: string | null;
  ocrBBoxes: OCRBBoxItem[];
  rapidfuzzMatches: RapidFuzzMatchItem[];
  extractedMedicines: ExtractedMedicineItem[];
  extractedBiomarkers: ExtractedBiomarkerItem[];
  savingsAnalysis: MedicationSavingsGroup[];
  telemetry: TelemetryBreakdown | null;
  piiRedactedCount: number;
}

type InspectorTab = "OCR" | "VLM_JSON" | "SALT_MATCH";

export function LiveAuditDrawer({
  open,
  onClose,
  previewImageUrl,
  ocrBBoxes,
  rapidfuzzMatches,
  extractedMedicines,
  extractedBiomarkers,
  savingsAnalysis,
  telemetry,
  piiRedactedCount,
}: LiveAuditDrawerProps) {
  const [tab, setTab] = useState<InspectorTab>("OCR");

  if (!open) return null;

  const vlmPayload =
    extractedMedicines.length > 0 ? extractedMedicines : extractedBiomarkers;
  const totalMs = Math.max(telemetry?.total_ms || 1, 1);

  const matchCount =
    rapidfuzzMatches.length > 0 ? rapidfuzzMatches.length : savingsAnalysis.length;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/35 backdrop-blur-sm">
      <div className="flex-1" onClick={onClose} aria-hidden="true" />
      <motion.aside
        initial={{ x: "100%" }}
        animate={{ x: 0 }}
        transition={{ type: "spring", stiffness: 360, damping: 34 }}
        aria-label="Tinkering Lab Live Audit"
        className="flex h-full w-full max-w-xl flex-col border-l border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between bg-slate-900 px-5 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <Cpu className="h-5 w-5 text-emerald-400" />
            <div>
              <h2 className="text-base font-extrabold">
                Tinkering Lab — Live Audit Inspector
              </h2>
              <p className="text-[11px] text-slate-400">
                Real-time OCR layout, MedGemma JSON &amp; RapidFuzz telemetry
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Live Audit"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-700 text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* DPDP Privacy & Engine Mode Badges */}
          <div className="flex flex-wrap gap-2">
            <span className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-1 text-xs font-bold text-teal-800">
              DPDP PII Masked: {piiRedactedCount}
            </span>
            <span className="rounded-lg border border-slate-200 bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700">
              OCR: Surya Layout / Fallback
            </span>
            <span className="rounded-lg border border-slate-200 bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700">
              VLM: MedGemma 1.5 4B / Deterministic
            </span>
          </div>

          {/* Latency Breakdown Bar */}
          {telemetry && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <div className="mb-1.5 flex items-center justify-between text-xs font-bold text-slate-800 tabular-nums">
                <span>Pipeline Stage Latency</span>
                <span>{telemetry.total_ms} ms total</span>
              </div>
              <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  style={{ width: `${(telemetry.preprocess_ms / totalMs) * 100}%` }}
                  className="bg-slate-600"
                />
                <div
                  style={{ width: `${(telemetry.ocr_ms / totalMs) * 100}%` }}
                  className="bg-teal-600"
                />
                <div
                  style={{ width: `${(telemetry.vlm_ms / totalMs) * 100}%` }}
                  className="bg-amber-500"
                />
                <div
                  style={{
                    width: `${((telemetry.salt_audit_ms + telemetry.lab_audit_ms) / totalMs) * 100}%`,
                  }}
                  className="bg-emerald-500"
                />
              </div>
              <div className="mt-2 grid grid-cols-2 gap-1 text-[11px] font-semibold text-slate-600 tabular-nums">
                <span>Pre-process: {telemetry.preprocess_ms} ms</span>
                <span>Surya OCR: {telemetry.ocr_ms} ms</span>
                <span>MedGemma VLM: {telemetry.vlm_ms} ms</span>
                <span>
                  Salt/Lab Audit:{" "}
                  {telemetry.salt_audit_ms + telemetry.lab_audit_ms} ms
                </span>
              </div>
            </div>
          )}

          {/* Tabbed Inspector */}
          <div
            role="tablist"
            className="flex overflow-hidden rounded-xl border border-slate-200 bg-slate-100 p-1"
          >
            {(
              [
                { id: "OCR", label: `OCR Boxes (${ocrBBoxes.length})` },
                { id: "VLM_JSON", label: "VLM JSON" },
                { id: "SALT_MATCH", label: `RapidFuzz (${matchCount})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={`min-h-[40px] flex-1 rounded-lg px-2 text-xs font-extrabold transition-all ${
                  tab === t.id
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {tab === "OCR" && (
            <div className="space-y-3">
              <h3 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-slate-500">
                <Eye className="h-4 w-4 text-teal-700" />
                Normalized 0..1000 Layout Blocks
              </h3>
              <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                {previewImageUrl ? (
                  <img
                    src={previewImageUrl}
                    alt="Document preview with OCR bounding boxes"
                    className="block w-full object-contain"
                  />
                ) : (
                  <div className="flex h-40 items-center justify-center text-sm font-semibold text-slate-500">
                    Upload a document or run a Sandbox preset to inspect OCR
                    boxes.
                  </div>
                )}
                {ocrBBoxes.length > 0 && (
                  <svg
                    viewBox="0 0 1000 1000"
                    preserveAspectRatio="none"
                    className="pointer-events-none absolute inset-0 h-full w-full"
                  >
                    {ocrBBoxes.map((box, idx) => {
                      const [x1, y1, x2, y2] = box.bbox;
                      return (
                        <rect
                          key={`${box.text}-${idx}`}
                          x={x1}
                          y={y1}
                          width={Math.max(10, x2 - x1)}
                          height={Math.max(10, y2 - y1)}
                          fill="rgba(15, 118, 110, 0.14)"
                          stroke="#0f766e"
                          strokeWidth="3"
                        />
                      );
                    })}
                  </svg>
                )}
              </div>

              <div className="space-y-1.5">
                {ocrBBoxes.map((box, idx) => (
                  <div
                    key={`${box.text}-${idx}`}
                    className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900">{box.text}</span>
                      {box.confidence !== undefined && (
                        <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-bold text-teal-800 tabular-nums">
                          {(box.confidence * 100).toFixed(0)}%
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                      [{box.bbox.join(", ")}] • {box.block_type}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === "VLM_JSON" && (
            <div>
              <h3 className="mb-2 text-xs font-extrabold uppercase tracking-wider text-slate-500">
                Pydantic-Validated Extraction JSON
              </h3>
              <pre className="max-h-[60vh] overflow-auto rounded-xl border border-slate-800 bg-slate-950 p-3.5 text-xs text-emerald-300">
                {JSON.stringify(vlmPayload, null, 2)}
              </pre>
            </div>
          )}

          {tab === "SALT_MATCH" && (
            <div className="space-y-2">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                RapidFuzz Salt Similarity &amp; Canonical Keys
              </h3>
              {rapidfuzzMatches.length > 0 ? (
                rapidfuzzMatches.map((m, idx) => (
                  <div
                    key={`${m.query}-${idx}`}
                    className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm"
                  >
                    <div>
                      <div className="font-bold text-slate-900">
                        {m.query} → {m.matched_brand}
                      </div>
                      <div className="font-mono text-[11px] text-teal-700">
                        {m.canonical_salt_key}
                      </div>
                    </div>
                    <div className="text-right tabular-nums">
                      <span className="rounded-md bg-teal-50 px-2 py-0.5 text-xs font-extrabold text-teal-800">
                        {m.similarity_score.toFixed(0)}%
                      </span>
                      {m.unit_price_inr > 0 && (
                        <div className="mt-0.5 text-[11px] font-semibold text-slate-600">
                          ₹{m.unit_price_inr.toFixed(2)}/unit
                        </div>
                      )}
                    </div>
                  </div>
                ))
              ) : savingsAnalysis.length > 0 ? (
                savingsAnalysis.map((s) => (
                  <div
                    key={s.prescribed_brand}
                    className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm"
                  >
                    <div>
                      <div className="font-bold text-slate-900">
                        {s.prescribed_brand}
                      </div>
                      <div className="text-xs font-semibold text-teal-700">
                        {s.canonical_salt}
                      </div>
                    </div>
                    <span className="rounded-md bg-teal-50 px-2.5 py-1 text-xs font-extrabold text-teal-800 tabular-nums">
                      {(s.match_confidence * 100).toFixed(0)}% match
                    </span>
                  </div>
                ))
              ) : (
                <p className="text-sm text-slate-500">
                  Run a prescription scan or Sandbox preset to inspect salt match
                  scores.
                </p>
              )}
            </div>
          )}
        </div>
      </motion.aside>
    </div>
  );
}
