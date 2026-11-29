import { useEffect, useState } from "react";
import { Loader2, Pill, Plus, Search, X } from "lucide-react";
import { auditMedications, searchMedicines } from "../api/client";
import type {
  ExtractedMedicineItem,
  MedicationAuditResponse,
  MedicineSearchOut,
} from "../types/dawalens";

interface QuickAddMedicineModalProps {
  profileId: string;
  profileName: string;
  onClose: () => void;
  onAdded: (auditRes: MedicationAuditResponse) => void;
}

const FREQ_OPTIONS = [
  { label: "Morning (1-0-0)", raw: "1-0-0", m: 1, a: 0, n: 0, sos: false },
  { label: "Morning & Night (1-0-1)", raw: "1-0-1", m: 1, a: 0, n: 1, sos: false },
  { label: "Night Only (0-0-1)", raw: "0-0-1", m: 0, a: 0, n: 1, sos: false },
  { label: "Thrice Daily (1-1-1)", raw: "1-1-1", m: 1, a: 1, n: 1, sos: false },
  { label: "As Needed (SOS)", raw: "SOS", m: 0, a: 0, n: 0, sos: true },
] as const;

export function QuickAddMedicineModal({
  profileId,
  profileName,
  onClose,
  onAdded,
}: QuickAddMedicineModalProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<MedicineSearchOut[]>([]);
  const [searching, setSearching] = useState(false);
  const [selected, setSelected] = useState<MedicineSearchOut | null>(null);
  const [freqIdx, setFreqIdx] = useState(0);
  const [foodTiming, setFoodTiming] = useState<
    "BEFORE_FOOD" | "AFTER_FOOD" | "ANY"
  >("AFTER_FOOD");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      return;
    }
    const timer = window.setTimeout(() => {
      setSearching(true);
      searchMedicines(trimmed, 12)
        .then(setResults)
        .catch(() => setResults([]))
        .finally(() => setSearching(false));
    }, 220);
    return () => window.clearTimeout(timer);
  }, [query]);

  const handleAdd = async () => {
    if (!selected) return;
    const f = FREQ_OPTIONS[freqIdx];
    const item: ExtractedMedicineItem = {
      brand_name: selected.brand_name,
      dosage_form: "TABLET",
      strength_text: selected.salt_display,
      raw_frequency: f.raw,
      morning_dose: f.m,
      afternoon_dose: f.a,
      night_dose: f.n,
      sos_only: f.sos,
      food_timing: foodTiming,
      confidence: 1.0,
    };

    setSubmitting(true);
    setError(null);
    try {
      const res = await auditMedications(profileId, [item]);
      onAdded(res);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not add medicine"
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-add-med-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
    >
      <div className="clinical-card w-full max-w-2xl p-6">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
              <Pill className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="quick-add-med-title"
                className="text-lg font-extrabold text-slate-900"
              >
                Quick Add Medicine (250k+ Indian Catalogue)
              </h2>
              <p className="text-xs font-medium text-slate-500">
                Adding to {profileName} • Checks duplicate salts &amp; Jan
                Aushadhi savings automatically
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Search Input */}
        <div className="relative mt-4">
          <Search className="pointer-events-none absolute left-3.5 top-3.5 h-5 w-5 text-slate-400" />
          <input
            type="text"
            autoFocus
            placeholder="Search brand or chemical salt (e.g. Telma 40, Pantoprazole, Dolo 650)..."
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelected(null);
            }}
            className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pl-11 pr-10 text-base font-medium text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20"
          />
          {searching && (
            <Loader2 className="absolute right-3.5 top-3.5 h-5 w-5 animate-spin text-teal-600" />
          )}
        </div>

        {/* Search Results */}
        {!selected && results.length > 0 && (
          <div className="mt-3 max-h-60 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-white">
            {results.map((med) => (
              <button
                key={med.id}
                type="button"
                onClick={() => setSelected(med)}
                className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-teal-50/70"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-900">
                      {med.brand_name}
                    </span>
                    {med.is_jan_aushadhi && (
                      <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                        Jan Aushadhi
                      </span>
                    )}
                  </div>
                  <div className="text-xs font-semibold text-teal-700">
                    {med.salt_display}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {med.manufacturer || "Generic"} • {med.pack_size_label}
                  </div>
                </div>
                <div className="text-right tabular-nums">
                  <div className="text-sm font-extrabold text-slate-900">
                    ₹{med.price_per_unit.toFixed(2)}/unit
                  </div>
                  <div className="text-[11px] text-slate-500">
                    MRP ₹{med.mrp_inr.toFixed(2)}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}

        {/* Selected Medicine Schedule Config */}
        {selected && (
          <div className="mt-4 space-y-4 rounded-xl border border-teal-200 bg-teal-50/50 p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  {selected.brand_name}
                </h3>
                <p className="text-xs font-semibold text-teal-800">
                  {selected.salt_display} • ₹{selected.price_per_unit.toFixed(2)}/unit
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="text-xs font-bold text-teal-700 hover:underline"
              >
                Change
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Daily Schedule
                </span>
                <select
                  value={freqIdx}
                  onChange={(e) => setFreqIdx(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900"
                >
                  {FREQ_OPTIONS.map((opt, idx) => (
                    <option key={opt.raw} value={idx}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Food Timing
                </span>
                <select
                  value={foodTiming}
                  onChange={(e) =>
                    setFoodTiming(
                      e.target.value as "BEFORE_FOOD" | "AFTER_FOOD" | "ANY"
                    )
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900"
                >
                  <option value="BEFORE_FOOD">Before Food (Empty Stomach)</option>
                  <option value="AFTER_FOOD">After Food</option>
                  <option value="ANY">Any Time</option>
                </select>
              </label>
            </div>
          </div>
        )}

        {error && (
          <p className="mt-3 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
            {error}
          </p>
        )}

        <div className="mt-5 flex justify-end gap-2.5 border-t border-slate-200 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!selected || submitting}
            onClick={handleAdd}
            className="flex items-center gap-1.5 rounded-xl bg-teal-700 px-5 text-sm font-bold text-white hover:bg-teal-800 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            <span>
              {submitting ? "Auditing & Saving..." : "Add & Run Salt Check"}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
