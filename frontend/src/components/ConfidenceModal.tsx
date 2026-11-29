import { useState } from "react";
import { AlertTriangle, CheckCircle2, X } from "lucide-react";
import type { ExtractedMedicineItem } from "../types/dawalens";

interface ConfidenceModalProps {
  items: ExtractedMedicineItem[];
  onConfirm: (verifiedItems: ExtractedMedicineItem[]) => void;
  onCancel: () => void;
}

export function ConfidenceModal({
  items,
  onConfirm,
  onCancel,
}: ConfidenceModalProps) {
  const [edited, setEdited] = useState<ExtractedMedicineItem[]>(() =>
    items.map((item) => ({ ...item }))
  );

  const updateField = (
    idx: number,
    field: keyof ExtractedMedicineItem,
    value: string | number
  ) => {
    setEdited((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row))
    );
  };

  const handleConfirm = () => {
    // Once user explicitly confirms, mark confidence as 1.00 so salt matching can proceed
    const confirmed = edited.map((item) => ({
      ...item,
      confidence: Math.max(item.confidence, 0.85),
    }));
    onConfirm(confirmed);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="conf-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
    >
      <div className="w-full max-w-2xl rounded-xl border-2 border-amber-600 bg-white p-6">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div className="flex items-center gap-3">
            <AlertTriangle className="h-7 w-7 shrink-0 text-clinical-amber" />
            <div>
              <h2
                id="conf-modal-title"
                className="text-xl font-bold text-slate-900"
              >
                Low-Confidence Handwriting Check (&lt; 0.80)
              </h2>
              <p className="text-sm text-slate-700">
                Automatic generic substitution is blocked until you confirm or
                correct these medicine names.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close modal"
            className="flex h-11 w-11 items-center justify-center rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-4 max-h-[55vh] overflow-y-auto">
          {edited.map((item, idx) => (
            <div
              key={`${item.brand_name}-${idx}`}
              className="rounded-lg border-2 border-amber-500 bg-amber-50 p-4"
            >
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-amber-900">
                  Extraction Confidence: {(item.confidence * 100).toFixed(0)}%
                </span>
                <span className="rounded bg-amber-200 px-2 py-0.5 text-xs font-bold text-amber-950">
                  Requires Confirmation
                </span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="text-sm font-bold text-slate-900">
                    Medicine Brand Name
                  </span>
                  <input
                    type="text"
                    value={item.brand_name}
                    onChange={(e) =>
                      updateField(idx, "brand_name", e.target.value)
                    }
                    className="mt-1 w-full rounded-lg border-2 border-slate-300 bg-white px-3 py-2 text-base font-semibold text-slate-900 focus:border-clinical-teal focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="text-sm font-bold text-slate-900">
                    Frequency (e.g., 1-0-0, BD, HS)
                  </span>
                  <input
                    type="text"
                    value={item.raw_frequency}
                    onChange={(e) =>
                      updateField(idx, "raw_frequency", e.target.value)
                    }
                    className="mt-1 w-full rounded-lg border-2 border-slate-300 bg-white px-3 py-2 text-base font-semibold text-slate-900 focus:border-clinical-teal focus:outline-none"
                  />
                </label>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-6 flex flex-wrap justify-end gap-3 border-t border-slate-200 pt-4">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[48px] rounded-lg border-2 border-slate-300 bg-white px-5 text-base font-bold text-slate-800 hover:bg-slate-100"
          >
            Recapture Photo
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            className="flex min-h-[48px] items-center gap-2 rounded-lg border-2 border-clinical-teal bg-clinical-teal px-5 text-base font-bold text-white hover:bg-clinical-tealDark"
          >
            <CheckCircle2 className="h-5 w-5" />
            <span>Confirm &amp; Run Salt Audit</span>
          </button>
        </div>
      </div>
    </div>
  );
}
