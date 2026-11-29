import { useState } from "react";
import { ChevronDown, ChevronUp, ShieldAlert } from "lucide-react";
import { CLINICAL_SAFETY_DISCLAIMER } from "../types/dawalens";

export function SafetyDisclaimer() {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <footer
      role="contentinfo"
      className="mx-auto mb-6 mt-12 w-full max-w-[1380px] px-4 sm:px-6"
    >
      <div className="flex items-start justify-between gap-3 rounded-2xl border border-amber-200/90 bg-amber-50/80 px-4 py-3 text-amber-950">
        <div className="flex items-start gap-2.5">
          <ShieldAlert
            className="mt-0.5 h-5 w-5 shrink-0 text-amber-700"
            aria-hidden="true"
          />
          <p className="text-xs font-medium leading-relaxed sm:text-sm">
            <span className="font-bold">Clinical Safety Notice: </span>
            {collapsed
              ? "Medication organisation & decision-support only. Always consult your doctor or pharmacist."
              : CLINICAL_SAFETY_DISCLAIMER}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          aria-label={collapsed ? "Expand notice" : "Collapse notice"}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-amber-800 hover:bg-amber-100"
        >
          {collapsed ? (
            <ChevronDown className="h-4 w-4" />
          ) : (
            <ChevronUp className="h-4 w-4" />
          )}
        </button>
      </div>
    </footer>
  );
}
