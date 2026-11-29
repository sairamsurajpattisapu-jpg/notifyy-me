import { useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  FileDown,
  Plus,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { downloadDoctorBriefPdf } from "../api/client";
import type {
  BiomarkerTrendSeries,
  LabObservationCreatePayload,
} from "../types/dawalens";

interface LabTrendsViewProps {
  profileId: string;
  profileName: string;
  series: BiomarkerTrendSeries[];
  loading: boolean;
  onAddObservation: (payload: LabObservationCreatePayload) => Promise<void>;
}

const BIOMARKER_PRESETS = [
  { code: "HBA1C", label: "HbA1c (%)", unit: "%" },
  { code: "EGFR", label: "eGFR (mL/min/1.73m²)", unit: "mL/min/1.73m²" },
  { code: "CREATININE", label: "Serum Creatinine (mg/dL)", unit: "mg/dL" },
  { code: "LDL", label: "LDL Cholesterol (mg/dL)", unit: "mg/dL" },
  { code: "TSH", label: "TSH (µIU/mL)", unit: "µIU/mL" },
  { code: "VIT_B12", label: "Vitamin B12 (pg/mL)", unit: "pg/mL" },
];

export function LabTrendsView({
  profileId,
  profileName,
  series,
  loading,
  onAddObservation,
}: LabTrendsViewProps) {
  const [selectedCode, setSelectedCode] = useState<string>("ALL");
  const [exporting, setExporting] = useState(false);
  const [exportSuccess, setExportSuccess] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const [logModalOpen, setLogModalOpen] = useState(false);
  const [newCode, setNewCode] = useState("HBA1C");
  const [newVal, setNewVal] = useState("");
  const [newDate, setNewDate] = useState(
    () => new Date().toISOString().slice(0, 10)
  );
  const [savingObs, setSavingObs] = useState(false);

  const handleExportPdf = async () => {
    if (!profileId) return;
    setExporting(true);
    setExportError(null);
    setExportSuccess(false);
    try {
      await downloadDoctorBriefPdf(profileId, profileName);
      setExportSuccess(true);
      window.setTimeout(() => setExportSuccess(false), 3500);
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : "Failed to export PDF"
      );
    } finally {
      setExporting(false);
    }
  };

  const handleLogSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericVal = parseFloat(newVal);
    if (Number.isNaN(numericVal)) return;
    const preset = BIOMARKER_PRESETS.find((b) => b.code === newCode);
    setSavingObs(true);
    try {
      await onAddObservation({
        biomarker_code: newCode,
        observed_value: numericVal,
        unit: preset?.unit,
        report_date: newDate,
      });
      setLogModalOpen(false);
      setNewVal("");
    } finally {
      setSavingObs(false);
    }
  };

  if (loading) {
    return (
      <div className="clinical-card p-10 text-center text-base font-semibold text-slate-500">
        Loading longitudinal lab trends...
      </div>
    );
  }

  const visibleSeries =
    selectedCode === "ALL"
      ? series
      : series.filter((s) => s.biomarker_code === selectedCode);

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="clinical-card flex flex-wrap items-center justify-between gap-4 p-5">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900">
            Longitudinal Lab Trends — {profileName}
          </h2>
          <p className="text-sm text-slate-500">
            Detects monotonic pre-threshold drift before diagnostic boundaries
            are crossed.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setLogModalOpen(true)}
            className="flex min-h-[46px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-800 hover:bg-slate-50"
          >
            <Plus className="h-4 w-4 text-teal-700" />
            <span>Log New Lab Result</span>
          </button>

          <button
            type="button"
            onClick={handleExportPdf}
            disabled={exporting || !profileId}
            className="flex min-h-[46px] items-center gap-2 rounded-xl bg-teal-700 px-5 text-sm font-bold text-white shadow-sm hover:bg-teal-800 disabled:opacity-60"
          >
            <FileDown className="h-4 w-4" />
            <span>
              {exporting
                ? "Generating PDF..."
                : "Export 1-Page Doctor Summary PDF"}
            </span>
          </button>
        </div>
      </div>

      {exportSuccess && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-sm font-bold text-emerald-900">
          <CheckCircle2 className="h-4 w-4 text-emerald-700" />
          <span>1-Page Doctor Clinical Summary PDF downloaded.</span>
        </div>
      )}

      {exportError && (
        <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-sm font-bold text-rose-900">
          {exportError}
        </div>
      )}

      {/* Biomarker Selector Pills */}
      {series.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSelectedCode("ALL")}
            className={`min-h-[40px] rounded-full border px-4 text-xs font-bold transition-colors ${
              selectedCode === "ALL"
                ? "border-slate-900 bg-slate-900 text-white"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            All Biomarkers ({series.length})
          </button>
          {series.map((bm) => (
            <button
              key={bm.biomarker_code}
              type="button"
              onClick={() => setSelectedCode(bm.biomarker_code)}
              className={`flex min-h-[40px] items-center gap-2 rounded-full border px-3.5 text-xs font-bold transition-colors ${
                selectedCode === bm.biomarker_code
                  ? "border-teal-700 bg-teal-700 text-white"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <span>{bm.biomarker_code}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] tabular-nums ${
                  bm.status === "WATCHLIST_DRIFT"
                    ? "bg-amber-500 text-white"
                    : bm.status === "OUT_OF_RANGE"
                    ? "bg-rose-600 text-white"
                    : "bg-emerald-600 text-white"
                }`}
              >
                {bm.latest_value} {bm.unit}
              </span>
            </button>
          ))}
        </div>
      )}

      {visibleSeries.length === 0 ? (
        <div className="clinical-card p-10 text-center text-base font-semibold text-slate-500">
          No lab observations recorded for this profile yet. Upload a Lab
          Report PDF, log a result, or run Sandbox Case 2.
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          {visibleSeries.map((bm) => {
            const isDrift = bm.status === "WATCHLIST_DRIFT";
            const isOor = bm.status === "OUT_OF_RANGE";

            return (
              <section
                key={bm.biomarker_code}
                className={`clinical-card p-5 ${
                  isOor
                    ? "border-rose-300"
                    : isDrift
                    ? "border-amber-300"
                    : ""
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-lg font-extrabold text-slate-900">
                      {bm.biomarker_label}
                    </h3>
                    <p className="text-xs font-medium text-slate-500 tabular-nums">
                      Latest:{" "}
                      <strong className="text-slate-900">
                        {bm.latest_value} {bm.unit}
                      </strong>{" "}
                      ({bm.latest_date}) • Delta{" "}
                      <strong
                        className={
                          isDrift || isOor ? "text-amber-700" : "text-teal-700"
                        }
                      >
                        {bm.pct_delta >= 0 ? "+" : ""}
                        {bm.pct_delta}%
                      </strong>
                    </p>
                  </div>

                  <span
                    className={`flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-extrabold uppercase tracking-wide ${
                      isOor
                        ? "bg-rose-600 text-white"
                        : isDrift
                        ? "bg-amber-600 text-white"
                        : "bg-emerald-600 text-white"
                    }`}
                  >
                    {isDrift ? (
                      <AlertTriangle className="h-3.5 w-3.5" />
                    ) : isOor ? (
                      <Activity className="h-3.5 w-3.5" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    )}
                    <span>{bm.status.replace(/_/g, " ")}</span>
                  </span>
                </div>

                <div
                  className={`mt-3 flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold ${
                    isDrift
                      ? "border-amber-300 bg-amber-50 text-amber-950"
                      : isOor
                      ? "border-rose-300 bg-rose-50 text-rose-950"
                      : "border-slate-200 bg-slate-50 text-slate-700"
                  }`}
                >
                  {bm.drift_direction === "RISING" && (
                    <TrendingUp className="h-4 w-4 shrink-0 text-amber-700" />
                  )}
                  {bm.drift_direction === "FALLING" && (
                    <TrendingDown className="h-4 w-4 shrink-0 text-amber-700" />
                  )}
                  <span>{bm.clinical_summary}</span>
                </div>

                <div className="mt-4 h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={bm.points}
                      margin={{ top: 10, right: 16, left: -12, bottom: 5 }}
                    >
                      <defs>
                        <linearGradient
                          id={`grad-${bm.biomarker_code}`}
                          x1="0"
                          y1="0"
                          x2="0"
                          y2="1"
                        >
                          <stop
                            offset="5%"
                            stopColor={isDrift ? "#d97706" : "#0f766e"}
                            stopOpacity={0.22}
                          />
                          <stop
                            offset="95%"
                            stopColor={isDrift ? "#d97706" : "#0f766e"}
                            stopOpacity={0.0}
                          />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis
                        dataKey="report_date"
                        tick={{ fontSize: 11, fill: "#64748b" }}
                      />
                      <YAxis
                        domain={["auto", "auto"]}
                        tick={{ fontSize: 11, fill: "#64748b" }}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#0f172a",
                          border: "none",
                          borderRadius: "10px",
                          color: "#f8fafc",
                          fontSize: "12px",
                        }}
                      />
                      {bm.ref_low != null && bm.ref_high != null && (
                        <ReferenceArea
                          y1={bm.ref_low}
                          y2={bm.ref_high}
                          fill="#10b981"
                          fillOpacity={0.12}
                        />
                      )}
                      <Area
                        type="monotone"
                        dataKey="observed_value"
                        stroke={isDrift ? "#b45309" : "#0f766e"}
                        strokeWidth={2.5}
                        fill={`url(#grad-${bm.biomarker_code})`}
                        dot={{ r: 4, fill: "#0f172a", strokeWidth: 2, stroke: "#fff" }}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Log New Lab Observation Modal */}
      {logModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
        >
          <div className="clinical-card w-full max-w-md p-6">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-lg font-extrabold text-slate-900">
                Log Lab Observation
              </h3>
              <button
                type="button"
                onClick={() => setLogModalOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleLogSubmit} className="mt-4 space-y-4">
              <label className="block">
                <span className="text-sm font-semibold text-slate-700">
                  Biomarker
                </span>
                <select
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-900"
                >
                  {BIOMARKER_PRESETS.map((b) => (
                    <option key={b.code} value={b.code}>
                      {b.label}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-sm font-semibold text-slate-700">
                    Observed Value
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={newVal}
                    onChange={(e) => setNewVal(e.target.value)}
                    placeholder="e.g. 6.2"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-semibold text-slate-900 tabular-nums"
                  />
                </label>

                <label className="block">
                  <span className="text-sm font-semibold text-slate-700">
                    Report Date
                  </span>
                  <input
                    type="date"
                    required
                    value={newDate}
                    onChange={(e) => setNewDate(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-semibold text-slate-900"
                  />
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setLogModalOpen(false)}
                  className="rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingObs}
                  className="rounded-xl bg-teal-700 px-5 text-sm font-bold text-white hover:bg-teal-800 disabled:opacity-60"
                >
                  {savingObs ? "Saving..." : "Save Reading"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
