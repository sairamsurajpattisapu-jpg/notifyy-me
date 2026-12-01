import { useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertOctagon,
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronDown,
  Eye,
  FileUp,
  FlaskConical,
  IndianRupee,
  KeyRound,
  Plus,
  ScanLine,
  ShieldAlert,
} from "lucide-react";
import { LabeledProgressIndicator } from "@/components/labeled-progress-indicator";
import { ShimmerButton } from "@/components/shimmer-button";
import { formatLabel } from "../lib/utils";
import type {
  DocType,
  DuplicateSaltAlert,
  ExtractedMedicineItem,
  MedicationSavingsGroup,
  OCRBBoxItem,
  SandboxCase,
  TelemetryBreakdown,
} from "../types/dawalens";
import type { IngestStageEvent } from "../api/client";
import { AnimatedNumber } from "./AnimatedNumber";

interface ScanSafetyViewProps {
  docType: DocType;
  onChangeDocType: (dt: DocType) => void;
  onUploadFile: (file: File) => void;
  isIngesting: boolean;
  stageEvent: IngestStageEvent | null;
  sandboxCases: SandboxCase[];
  activeSandboxId: string | null;
  onRunSandboxCase: (sc: SandboxCase) => void;
  previewImageUrl: string | null;
  ocrBBoxes: OCRBBoxItem[];
  telemetry: TelemetryBreakdown | null;
  extractionEngine: string | null;
  extractionNotice: string | null;
  extractedMedicines: ExtractedMedicineItem[];
  duplicateAlerts: DuplicateSaltAlert[];
  savingsAnalysis: MedicationSavingsGroup[];
  totalMonthlySavings: number;
  onSaveToRoutine: () => void;
  savingRoutine: boolean;
  routineSavedBanner: boolean;
  onInspectLowConfidence: () => void;
  onOpenIntegrations: () => void;
  onOpenQuickAddMed: () => void;
}

const PIPELINE_LABELS = [
  "Masking personal details...",
  "Reading document layout...",
  "Extracting medicines...",
  "Checking duplicate salts & labs...",
];

function getScenarioDisplayTitle(sc: SandboxCase): string {
  if (sc.case_id.includes("1") || sc.duplicate_alerts.length > 0) {
    return "Overlapping acidity & pain meds";
  }
  if (sc.case_id.includes("2") || sc.doc_type === "LAB_REPORT") {
    return "Rising HbA1c & kidney trend";
  }
  if (sc.case_id.includes("3")) {
    return "Unclear photo warning";
  }
  return sc.title;
}

function getScenarioDisplaySubtitle(sc: SandboxCase): string {
  if (sc.case_id.includes("1") || sc.duplicate_alerts.length > 0) {
    return "Pantocid DSR + Zerodol-P alongside active Pan-D + Dolo 650";
  }
  if (sc.case_id.includes("2") || sc.doc_type === "LAB_REPORT") {
    return "Ramesh • HbA1c 5.6 → 6.4% and eGFR 88 → 78";
  }
  if (sc.case_id.includes("3")) {
    return 'Low photo clarity on "Tab Telm... 40" — asks for clearer image';
  }
  return sc.subtitle;
}

function getScenarioSeverity(sc: SandboxCase): {
  barClass: string;
  badgeClass: string;
  label: string;
} {
  if (sc.duplicate_alerts.length > 0 || sc.case_id.includes("1")) {
    return {
      barClass: "bg-gradient-to-r from-rose-600 to-rose-400",
      badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
      label: "Duplicate salt",
    };
  }
  if (sc.doc_type === "LAB_REPORT" || sc.case_id.includes("2")) {
    return {
      barClass: "bg-gradient-to-r from-amber-600 to-amber-400",
      badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
      label: "Lab alert",
    };
  }
  return {
    barClass: "bg-gradient-to-r from-teal-600 to-emerald-500",
    badgeClass: "bg-teal-50 text-teal-800 border-teal-200",
    label: "Clarity check",
  };
}

export function ScanSafetyView({
  docType,
  onChangeDocType,
  onUploadFile,
  isIngesting,
  stageEvent,
  sandboxCases,
  activeSandboxId,
  onRunSandboxCase,
  previewImageUrl,
  ocrBBoxes,
  telemetry,
  extractionEngine,
  extractionNotice,
  extractedMedicines,
  duplicateAlerts,
  savingsAnalysis,
  totalMonthlySavings,
  onSaveToRoutine,
  savingRoutine,
  routineSavedBanner,
  onInspectLowConfidence,
  onOpenIntegrations,
  onOpenQuickAddMed,
}: ScanSafetyViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [hoveredMedIdx, setHoveredMedIdx] = useState<number | null>(null);
  const [zoomPct, setZoomPct] = useState<100 | 115 | 130>(100);
  const [expandedSavingsBrand, setExpandedSavingsBrand] = useState<string | null>(
    null
  );

  const handleFiles = (files: FileList | null) => {
    if (files && files.length > 0) {
      onUploadFile(files[0]);
    }
  };

  const hasLowConf = extractedMedicines.some((m) => m.confidence < 0.8);
  const stagePct =
    stageEvent?.stage === "SALT_AUDIT" || stageEvent?.stage === "LAB_AUDIT"
      ? "88%"
      : stageEvent?.stage === "VLM"
      ? "64%"
      : stageEvent?.stage === "OCR"
      ? "38%"
      : "18%";

  const activeScenario = sandboxCases.find((c) => c.case_id === activeSandboxId);

  return (
    <div className="space-y-6">
      {/* Clinical Case Scenarios — Instant Safety Audit */}
      <section className="clinical-card p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
              <FlaskConical className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                Clinical Case Scenarios — Instant Safety Audit
              </h2>
              <p className="text-xs font-medium text-slate-500">
                Real-world prescription &amp; lab examples
              </p>
            </div>
          </div>
          <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 font-mono text-[11px] font-bold text-slate-600">
            {sandboxCases.length} Diagnostic Scenarios
          </span>
        </div>

        <div className="grid gap-3.5 md:grid-cols-3">
          {sandboxCases.map((sc, idx) => {
            const isSelected = activeSandboxId === sc.case_id;
            const sev = getScenarioSeverity(sc);

            return (
              <motion.button
                key={sc.case_id}
                type="button"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.04, duration: 0.28 }}
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.985 }}
                onClick={() => onRunSandboxCase(sc)}
                className={`relative flex min-h-[48px] flex-col items-start overflow-hidden rounded-2xl border p-4 text-left transition-all ${
                  isSelected
                    ? "border-teal-600 bg-teal-50/60 shadow-[0_0_0_3px_rgba(13,148,136,0.14),0_12px_24px_-8px_rgba(15,118,110,0.2)]"
                    : "border-slate-900/[0.08] bg-slate-50/70 hover:border-teal-300 hover:bg-white"
                }`}
              >
                {/* Severity indicator bar */}
                <span
                  aria-hidden="true"
                  className={`absolute inset-x-0 top-0 h-1 ${sev.barClass}`}
                />

                <div className="mt-1 flex w-full items-center justify-between gap-2">
                  <span className="rounded-md bg-slate-900 px-2 py-0.5 text-[11px] font-semibold text-white">
                    {sc.target_relation} • {formatLabel(sc.doc_type)}
                  </span>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${sev.badgeClass}`}
                  >
                    {sev.label}
                  </span>
                </div>

                <span className="mt-2.5 text-sm font-extrabold text-slate-900">
                  {getScenarioDisplayTitle(sc)}
                </span>
                <span className="mt-1 text-xs leading-relaxed text-slate-600">
                  {getScenarioDisplaySubtitle(sc)}
                </span>

                {isSelected && (
                  <span className="mt-2.5 inline-flex items-center gap-1 font-mono text-[11px] font-bold text-teal-800">
                    <CheckCircle2 className="h-3 w-3" />
                    Loaded
                  </span>
                )}
              </motion.button>
            );
          })}
        </div>

        {/* Instant Animated Inspection Banner for Selected Scenario */}
        <AnimatePresence>
          {activeScenario && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden"
            >
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-teal-200/80 bg-teal-50/50 px-4 py-3 text-xs">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-teal-700 font-mono text-[11px] font-extrabold text-white">
                    FX
                  </span>
                  <div>
                    <span className="font-extrabold text-slate-900">
                      {getScenarioDisplayTitle(activeScenario)}:
                    </span>{" "}
                    <span className="font-medium text-slate-700">
                      {activeScenario.description}
                    </span>
                  </div>
                </div>
                <span className="font-mono text-[11px] font-bold text-teal-800">
                  {activeScenario.extracted_medicines.length} meds •{" "}
                  {activeScenario.duplicate_alerts.length} alerts •{" "}
                  {activeScenario.telemetry_ms.total_ms} ms
                </span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      {/* Reactive Upload & Laser-Scan Dropzone */}
      <section className="clinical-card p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">
              Upload a prescription or lab report
            </h2>
            <p className="text-xs font-medium text-slate-500">
              Photos (JPG, PNG) or PDFs. Personal details stay private on your
              device.
            </p>
          </div>

          <div
            role="group"
            aria-label="Document type"
            className="flex overflow-hidden rounded-xl border border-slate-900/[0.08] bg-slate-100 p-0.5"
          >
            <button
              type="button"
              onClick={() => onChangeDocType("PRESCRIPTION")}
              className={`min-h-[40px] rounded-lg px-3.5 text-xs font-bold transition-all ${
                docType === "PRESCRIPTION"
                  ? "bg-white text-teal-800 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Prescription (Rx)
            </button>
            <button
              type="button"
              onClick={() => onChangeDocType("LAB_REPORT")}
              className={`min-h-[40px] rounded-lg px-3.5 text-xs font-bold transition-all ${
                docType === "LAB_REPORT"
                  ? "bg-white text-teal-800 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Lab Report (PDF)
            </button>
          </div>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            handleFiles(e.dataTransfer.files);
          }}
          className={`relative mt-4 flex flex-col items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed p-7 text-center transition-all ${
            dragOver
              ? "border-teal-600 bg-teal-50/75 shadow-[inset_0_0_0_2px_rgba(13,148,136,0.15)]"
              : "border-slate-300/90 bg-slate-50/60 hover:border-teal-400/70"
          }`}
        >
          {/* Animated Optical Corner Brackets */}
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute left-3 top-3 h-5 w-5 rounded-tl-lg border-l-2 border-t-2 transition-all duration-200 ${
              dragOver
                ? "scale-110 border-teal-600"
                : "border-slate-400/60"
            }`}
          />
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute right-3 top-3 h-5 w-5 rounded-tr-lg border-r-2 border-t-2 transition-all duration-200 ${
              dragOver
                ? "scale-110 border-teal-600"
                : "border-slate-400/60"
            }`}
          />
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute bottom-3 left-3 h-5 w-5 rounded-bl-lg border-b-2 border-l-2 transition-all duration-200 ${
              dragOver
                ? "scale-110 border-teal-600"
                : "border-slate-400/60"
            }`}
          />
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute bottom-3 right-3 h-5 w-5 rounded-br-lg border-b-2 border-r-2 transition-all duration-200 ${
              dragOver
                ? "scale-110 border-teal-600"
                : "border-slate-400/60"
            }`}
          />

          {/* Interactive Laser Scan Sweep while OCR/extraction runs */}
          {isIngesting && (
            <div
              aria-hidden="true"
              className="animate-laser-sweep pointer-events-none absolute inset-x-4 z-10 h-0.5 bg-gradient-to-r from-transparent via-emerald-500 to-transparent shadow-[0_0_16px_3px_rgba(16,185,129,0.65)]"
            />
          )}

          <div
            className={`flex h-12 w-12 items-center justify-center rounded-2xl transition-colors ${
              isIngesting
                ? "bg-emerald-100 text-emerald-700"
                : "bg-teal-50 text-teal-700"
            }`}
          >
            {isIngesting ? (
              <ScanLine className="h-6 w-6 animate-pulse" aria-hidden="true" />
            ) : (
              <FileUp className="h-6 w-6" aria-hidden="true" />
            )}
          </div>
          <p className="mt-2.5 text-sm font-extrabold text-slate-900">
            {isIngesting
              ? "Reading document & masking personal details..."
              : "Drop your prescription or lab PDF here, or choose a file"}
          </p>
          <p className="text-xs text-slate-500">
            Or capture directly with your smartphone camera
          </p>

          <div className="mt-4 flex flex-wrap justify-center gap-3">
            <ShimmerButton
              type="button"
              disabled={isIngesting}
              onClick={() => fileInputRef.current?.click()}
            >
              <FileUp className="h-4 w-4" />
              <span>Upload File (.jpg, .png, .pdf)</span>
            </ShimmerButton>

            <motion.button
              type="button"
              whileTap={{ scale: 0.985 }}
              disabled={isIngesting}
              onClick={() => cameraInputRef.current?.click()}
              className="flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
            >
              <Camera className="h-4 w-4 text-teal-700" />
              <span>Capture Camera</span>
            </motion.button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".jpg,.jpeg,.png,.pdf"
            className="hidden"
            onChange={(e) => handleFiles(e.target.files)}
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => handleFiles(e.target.files)}
          />
        </div>

        {/* LabeledProgressIndicator during SSE */}
        {isIngesting && (
          <div className="mt-5 rounded-2xl border border-teal-200 bg-teal-50/50 py-5">
            <LabeledProgressIndicator
              labels={PIPELINE_LABELS}
              progress={stagePct}
              intervalMs={1400}
            />
          </div>
        )}
      </section>

      {/* Cross-Doctor Duplicate Salt Alert Cards */}
      {duplicateAlerts.length > 0 && (
        <section aria-label="Duplicate Salt Alerts" className="space-y-3">
          {duplicateAlerts.map((alert, idx) => (
            <motion.div
              key={`${alert.new_brand}-${alert.existing_brand}-${idx}`}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className={`flex items-start gap-3.5 rounded-2xl border p-4 shadow-sm ${
                alert.severity === "HIGH"
                  ? "animate-crimson-aura border-rose-300 bg-rose-50/90 text-rose-950"
                  : "border-amber-300 bg-amber-50/90 text-amber-950"
              }`}
            >
              {alert.severity === "HIGH" ? (
                <AlertOctagon className="mt-0.5 h-6 w-6 shrink-0 text-rose-600" />
              ) : (
                <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-amber-600" />
              )}
              <div className="flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      alert.severity === "HIGH"
                        ? "bg-rose-600 text-white"
                        : "bg-amber-600 text-white"
                    }`}
                  >
                    {formatLabel(alert.severity)} • {formatLabel(alert.alert_type)}
                  </span>
                  <span className="text-xs font-bold">
                    {alert.new_brand} ↔ {alert.existing_brand}
                  </span>
                </div>
                <p className="mt-1 text-sm font-bold">{alert.clinical_note}</p>
              </div>
            </motion.div>
          ))}
        </section>
      )}

      {/* Split-Screen Document Inspector & Extracted Medicines */}
      {(previewImageUrl || extractedMedicines.length > 0) && (
        <section className="grid gap-6 lg:grid-cols-12">
          <div className="clinical-card p-4 lg:col-span-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                  <Eye className="h-4 w-4 text-teal-700" />
                  <span>Document Scan View</span>
                </h3>
              </div>
              <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5 font-mono text-[11px] font-bold">
                {([100, 115, 130] as const).map((z) => (
                  <button
                    key={z}
                    type="button"
                    onClick={() => setZoomPct(z)}
                    className={`min-h-[26px] rounded-md px-2 transition-colors ${
                      zoomPct === z
                        ? "bg-white text-teal-800 shadow-sm"
                        : "text-slate-500 hover:text-slate-900"
                    }`}
                  >
                    {z === 100 ? "Fit" : `${z}%`}
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-clinical-grid relative overflow-auto rounded-xl border border-slate-200 p-2">
              <div
                className="relative mx-auto overflow-hidden rounded-lg transition-transform duration-200"
                style={{
                  transform: `scale(${zoomPct / 100})`,
                  transformOrigin: "top left",
                }}
              >
                {previewImageUrl ? (
                  <img
                    src={previewImageUrl}
                    alt="Scanned prescription or lab document"
                    className="block w-full object-contain"
                  />
                ) : (
                  <div className="flex h-56 items-center justify-center text-sm font-semibold text-slate-500">
                    Digital PDF ({ocrBBoxes.length} layout blocks)
                  </div>
                )}

                {(extractedMedicines.length > 0 || ocrBBoxes.length > 0) && (
                  <svg
                    viewBox="0 0 1000 1000"
                    preserveAspectRatio="none"
                    className="pointer-events-none absolute inset-0 h-full w-full"
                  >
                    {extractedMedicines.length > 0
                      ? extractedMedicines.map((med, idx) => {
                          if (!med.bbox) return null;
                          const [x1, y1, x2, y2] = med.bbox;
                          const w = Math.max(16, x2 - x1);
                          const h = Math.max(16, y2 - y1);
                          const isLow = med.confidence < 0.8;
                          const isHovered = hoveredMedIdx === idx;
                          const stroke = isLow ? "#d97706" : "#059669";
                          const fill = isLow
                            ? isHovered
                              ? "rgba(217, 119, 6, 0.25)"
                              : "rgba(217, 119, 6, 0.10)"
                            : isHovered
                            ? "rgba(5, 150, 105, 0.25)"
                            : "rgba(5, 150, 105, 0.10)";
                          const cLen = 18;
                          return (
                            <g key={`${med.brand_name}-${idx}`}>
                              <rect
                                x={x1}
                                y={y1}
                                width={w}
                                height={h}
                                fill={fill}
                                stroke={stroke}
                                strokeWidth={isHovered ? 4 : 2}
                                strokeDasharray={isLow ? "6 4" : undefined}
                              />
                              <path
                                d={`M ${x1} ${y1 + cLen} L ${x1} ${y1} L ${x1 + cLen} ${y1} M ${x2 - cLen} ${y1} L ${x2} ${y1} L ${x2} ${y1 + cLen} M ${x1} ${y2 - cLen} L ${x1} ${y2} L ${x1 + cLen} ${y2} M ${x2 - cLen} ${y2} L ${x2} ${y2} L ${x2} ${y2 - cLen}`}
                                fill="none"
                                stroke={stroke}
                                strokeWidth={isHovered ? 7 : 5}
                              />
                              <rect
                                x={x1}
                                y={Math.max(0, y1 - 28)}
                                width={86}
                                height={26}
                                rx={6}
                                fill={stroke}
                              />
                              <text
                                x={x1 + 8}
                                y={Math.max(18, y1 - 10)}
                                fill="#ffffff"
                                fontSize="16"
                                fontWeight="bold"
                              >
                                #{idx + 1} {(med.confidence * 100).toFixed(0)}%
                              </text>
                            </g>
                          );
                        })
                      : ocrBBoxes.map((box, idx) => {
                          const [x1, y1, x2, y2] = box.bbox;
                          return (
                            <rect
                              key={`${box.text}-${idx}`}
                              x={x1}
                              y={y1}
                              width={Math.max(12, x2 - x1)}
                              height={Math.max(12, y2 - y1)}
                              fill="rgba(15, 118, 110, 0.12)"
                              stroke="#0f766e"
                              strokeWidth="3"
                            />
                          );
                        })}
                  </svg>
                )}
              </div>
            </div>
          </div>

          <div className="clinical-card p-5 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Extracted Medicines ({extractedMedicines.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Hover to highlight bounding box. Items &lt; 80% require manual
                  verification.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {hasLowConf && (
                  <button
                    type="button"
                    onClick={onInspectLowConfidence}
                    className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-amber-400 bg-amber-100 px-3.5 text-xs font-bold text-amber-950 hover:bg-amber-200"
                  >
                    <AlertTriangle className="h-4 w-4" />
                    <span>Verify Low-Confidence</span>
                  </button>
                )}
                {extractedMedicines.length > 0 && (
                  <ShimmerButton
                    type="button"
                    onClick={onSaveToRoutine}
                    disabled={savingRoutine}
                    className="min-h-[42px] px-4 py-2 text-xs"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>
                      {savingRoutine
                        ? "Saving..."
                        : "Add All Verified to Routine"}
                    </span>
                  </ShimmerButton>
                )}
              </div>
            </div>

            {routineSavedBanner && (
              <div className="mt-3 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-900">
                Medicines confirmed and added to the Elder Pill Routine.
              </div>
            )}

            {extractedMedicines.length === 0 && !isIngesting && (
              <div className="mt-4 space-y-3 rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                  <div>
                    <h4 className="text-sm font-extrabold text-amber-950">
                      Handwriting Vision Key Needed or No Lines Matched
                    </h4>
                    <p className="mt-1 text-xs leading-relaxed text-amber-900">
                      {extractionNotice ||
                        "Local CPU OCR cannot decode cursive doctor handwriting alone. Connect a free Gemini 2.5 Flash or Groq Vision key, or add medicines manually from the photo."}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <ShimmerButton
                    type="button"
                    onClick={onOpenIntegrations}
                    className="min-h-[40px] px-4 py-2 text-xs"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    <span>Connect Free Gemini / Groq Vision Key</span>
                  </ShimmerButton>
                  <button
                    type="button"
                    onClick={onOpenQuickAddMed}
                    className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-800 hover:bg-slate-50"
                  >
                    <Plus className="h-3.5 w-3.5 text-teal-700" />
                    <span>Add Medicine Manually from Photo</span>
                  </button>
                </div>
              </div>
            )}

            <div className="mt-4 space-y-2.5">
              {extractedMedicines.map((med, i) => {
                const lowConf = med.confidence < 0.8;
                return (
                  <div
                    key={`${med.brand_name}-${i}`}
                    onMouseEnter={() => setHoveredMedIdx(i)}
                    onMouseLeave={() => setHoveredMedIdx(null)}
                    className={`rounded-xl border p-3.5 transition-all ${
                      lowConf
                        ? "border-amber-300 bg-amber-50/80"
                        : "border-slate-200 bg-slate-50/70 hover:border-teal-400 hover:bg-white"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-base font-extrabold text-slate-900">
                          {med.brand_name}
                        </p>
                        <p className="text-xs font-medium text-slate-600">
                          {med.strength_text || formatLabel(med.dosage_form)} •{" "}
                          {med.raw_frequency} (
                          {formatLabel(med.food_timing)})
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-extrabold tabular-nums ${
                          lowConf
                            ? "bg-amber-600 text-white"
                            : "bg-emerald-600 text-white"
                        }`}
                      >
                        {(med.confidence * 100).toFixed(0)}% conf
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* Expandable Generic & Jan Aushadhi Rupee Savings Cards */}
      {savingsAnalysis.length > 0 && (
        <section className="clinical-card p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h3 className="text-lg font-extrabold text-slate-900">
                Exact-Salt Generic &amp; Jan Aushadhi Savings
              </h3>
              <p className="text-xs text-slate-500">
                Unit-normalised ₹/tablet comparison across identical chemical
                salts.
              </p>
            </div>
            <div className="flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 font-mono text-emerald-900 tabular-nums">
              <IndianRupee className="h-4 w-4 text-emerald-700" />
              <span className="text-sm font-extrabold">
                ₹<AnimatedNumber value={totalMonthlySavings} />/mo Est. Savings
              </span>
            </div>
          </div>

          <div className="mt-4 space-y-3">
            {savingsAnalysis.map((group) => {
              const isOpen =
                expandedSavingsBrand === null ||
                expandedSavingsBrand === group.prescribed_brand;
              const bestAlt = group.alternatives[0];

              return (
                <div
                  key={group.prescribed_brand}
                  className="overflow-hidden rounded-2xl border border-slate-200/90 bg-slate-50/50"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedSavingsBrand((cur) =>
                        cur === group.prescribed_brand
                          ? "__none__"
                          : group.prescribed_brand
                      )
                    }
                    className="flex w-full flex-wrap items-center justify-between gap-3 bg-white px-4 py-3 text-left transition-colors hover:bg-slate-50"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-base font-extrabold text-slate-900">
                          {group.prescribed_brand}
                        </span>
                        <span className="rounded-md bg-teal-50 px-2 py-0.5 font-mono text-[11px] font-bold text-teal-800 tabular-nums">
                          {(group.match_confidence * 100).toFixed(0)}% match
                        </span>
                      </div>
                      <div className="text-xs font-semibold text-teal-700">
                        {group.canonical_salt}
                      </div>
                    </div>

                    <div className="flex items-center gap-4 tabular-nums">
                      <div className="text-right">
                        <div className="text-xs font-medium text-slate-500">
                          Prescribed
                        </div>
                        <div className="font-mono text-sm font-extrabold text-slate-900">
                          {group.prescribed_unit_price_inr != null
                            ? `₹${group.prescribed_unit_price_inr.toFixed(2)}/unit`
                            : "—"}
                        </div>
                      </div>
                      {bestAlt && (
                        <div className="rounded-lg bg-emerald-50 px-2.5 py-1 text-right">
                          <div className="text-[10px] font-bold uppercase text-emerald-700">
                            Save up to
                          </div>
                          <div className="font-mono text-sm font-extrabold text-emerald-800">
                            ₹{bestAlt.estimated_monthly_savings_inr.toFixed(0)}/mo
                          </div>
                        </div>
                      )}
                      <ChevronDown
                        className={`h-4 w-4 text-slate-400 transition-transform ${
                          isOpen ? "rotate-180" : ""
                        }`}
                      />
                    </div>
                  </button>

                  {isOpen && (
                    <div className="border-t border-slate-100 p-4">
                      {group.multi_salt_warning ? (
                        <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-bold text-amber-950">
                          <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600" />
                          <span>{group.multi_salt_warning}</span>
                        </div>
                      ) : group.alternatives.length === 0 ? (
                        <span className="text-xs text-slate-500">
                          No lower-priced alternative found.
                        </span>
                      ) : (
                        <div className="grid gap-2.5 sm:grid-cols-2">
                          {group.alternatives.map((alt) => (
                            <div
                              key={alt.brand_name}
                              className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 ${
                                alt.is_jan_aushadhi
                                  ? "border-emerald-300 bg-emerald-50/80"
                                  : "border-slate-200 bg-white"
                              }`}
                            >
                              <div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-sm font-bold text-slate-900">
                                    {alt.brand_name}
                                  </span>
                                  {alt.is_jan_aushadhi && (
                                    <span className="rounded bg-emerald-700 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                      Jan Aushadhi
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  {alt.manufacturer || "Generic"} •{" "}
                                  {alt.pack_size_label || "Pack"}
                                </div>
                              </div>
                              <div className="text-right font-mono tabular-nums">
                                <div className="text-sm font-extrabold text-slate-900">
                                  ₹{alt.unit_price_inr.toFixed(2)}/unit
                                </div>
                                <div className="text-[11px] font-bold text-emerald-700">
                                  Save ₹{alt.estimated_monthly_savings_inr.toFixed(0)}/mo
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
