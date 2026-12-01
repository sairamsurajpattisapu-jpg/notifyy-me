import { motion } from "motion/react";

export type SlotKey = "morning" | "afternoon" | "evening" | "night" | "sos";

export interface PillVisualStyle {
  kind: "capsule" | "tablet" | "oblong";
  primary: string;
  secondary: string;
  glow: string;
}

export function getPillVisual(brandName: string, slot: string): PillVisualStyle {
  const lower = brandName.toLowerCase();
  if (lower.includes("dsr") || lower.includes("cap") || lower.includes("pan") || slot === "morning") {
    return {
      kind: "capsule",
      primary: "#0F766E",
      secondary: "#F59E0B",
      glow: "rgba(15, 118, 110, 0.22)",
    };
  }
  if (lower.includes("met") || lower.includes("gly") || slot === "afternoon") {
    return {
      kind: "tablet",
      primary: "#0284C7",
      secondary: "#E0F2FE",
      glow: "rgba(2, 132, 199, 0.2)",
    };
  }
  if (slot === "night" || lower.includes("ator") || lower.includes("rosu")) {
    return {
      kind: "oblong",
      primary: "#4F46E5",
      secondary: "#C7D2FE",
      glow: "rgba(79, 70, 229, 0.22)",
    };
  }
  return {
    kind: "tablet",
    primary: "#0D9488",
    secondary: "#CCFBF1",
    glow: "rgba(13, 148, 136, 0.2)",
  };
}

export function Pill3DIcon({
  brandName,
  slot,
  taken = false,
  size = 44,
}: {
  brandName: string;
  slot: string;
  taken?: boolean;
  size?: number;
}) {
  const style = getPillVisual(brandName, slot);

  if (taken) {
    return (
      <motion.div
        initial={{ scale: 0.7, rotate: -12 }}
        animate={{ scale: 1, rotate: 0 }}
        transition={{ type: "spring", stiffness: 420, damping: 22 }}
        style={{ width: size, height: size }}
        className="flex shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-700 text-white shadow-[0_6px_16px_-4px_rgba(16,185,129,0.5)]"
      >
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={2.75}>
          <motion.path
            d="M5 12.5l4.5 4.5L19 7.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.35, ease: "easeOut" }}
          />
        </svg>
      </motion.div>
    );
  }

  return (
    <div
      style={{
        width: size,
        height: size,
        boxShadow: `0 6px 16px -6px ${style.glow}`,
      }}
      className="flex shrink-0 items-center justify-center rounded-2xl border border-slate-900/[0.06] bg-gradient-to-br from-white to-slate-50"
    >
      {style.kind === "capsule" && (
        <svg viewBox="0 0 40 40" className="h-7 w-7" aria-hidden="true">
          <g transform="rotate(-35 20 20)">
            <rect x="6" y="13" width="14" height="14" rx="7" fill={style.primary} />
            <rect x="19" y="13" width="15" height="14" rx="7" fill={style.secondary} />
            <rect x="18" y="13" width="4" height="14" fill={style.primary} />
            <path d="M10 16.5h18" stroke="rgba(255,255,255,0.55)" strokeWidth="2.2" strokeLinecap="round" />
          </g>
        </svg>
      )}
      {style.kind === "tablet" && (
        <svg viewBox="0 0 40 40" className="h-7 w-7" aria-hidden="true">
          <circle cx="20" cy="21" r="12" fill={style.primary} opacity="0.18" />
          <circle cx="20" cy="19" r="11.5" fill={style.secondary} stroke={style.primary} strokeWidth="2.2" />
          <path d="M12.5 19h15" stroke={style.primary} strokeWidth="2" strokeLinecap="round" />
          <path d="M14 13.5a7 7 0 0 1 8-2" stroke="rgba(255,255,255,0.85)" strokeWidth="2" strokeLinecap="round" />
        </svg>
      )}
      {style.kind === "oblong" && (
        <svg viewBox="0 0 40 40" className="h-7 w-7" aria-hidden="true">
          <g transform="rotate(-25 20 20)">
            <rect x="7" y="13" width="26" height="14" rx="7" fill={style.primary} />
            <path d="M20 14v12" stroke="rgba(255,255,255,0.45)" strokeWidth="1.8" />
            <path d="M12 16.5h14" stroke="rgba(255,255,255,0.5)" strokeWidth="2" strokeLinecap="round" />
          </g>
        </svg>
      )}
    </div>
  );
}

export function getFoodInstructionLabel(foodTiming: string, slot: string): string {
  if (foodTiming === "BEFORE_FOOD") {
    return slot === "morning" ? "Before Breakfast" : "Before Food";
  }
  if (foodTiming === "ANY") return "Any Time";
  if (slot === "morning") return "After Breakfast";
  if (slot === "afternoon") return "After Lunch";
  if (slot === "night") return "After Dinner";
  return "After Food";
}

export function getCountdownBadge(slot: string, index: number, taken: boolean): {
  label: string;
  urgent: boolean;
} {
  if (taken) {
    return { label: "Completed", urgent: false };
  }
  if (slot === "morning") {
    return index === 0
      ? { label: "Due Now", urgent: true }
      : { label: "Due in 14 mins", urgent: true };
  }
  if (slot === "afternoon") {
    return { label: "Due in 3h 20m", urgent: false };
  }
  if (slot === "evening" || slot === "sos") {
    return { label: "As Needed • Ready", urgent: false };
  }
  return { label: "Scheduled 9:30 PM", urgent: false };
}

export function formatReminderSpeech(
  profileName: string,
  slot: string,
  brandName: string,
  foodTiming: string
): string {
  const firstName = profileName.split(" ")[0] || "Patient";
  const foodPhrase = getFoodInstructionLabel(foodTiming, slot).toLowerCase();
  const slotWord = slot === "sos" ? "as-needed" : slot;
  return `Time for ${firstName}'s ${slotWord} ${brandName}, ${foodPhrase}.`;
}
