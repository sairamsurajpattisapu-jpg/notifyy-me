import { useState } from "react";
import { motion } from "motion/react";
import {
  ArrowRight,
  BellRing,
  CheckCircle2,
  Clock,
} from "lucide-react";
import type { ProfileScheduleResponse, ScheduleCardItem } from "../types/dawalens";
import { AnimatedNumber } from "./AnimatedNumber";
import {
  getCountdownBadge,
  getFoodInstructionLabel,
  Pill3DIcon,
} from "./PillArtwork";
import type { ReminderTarget } from "./PillReminderModal";

interface LiveDoseBannerProps {
  schedule: ProfileScheduleResponse | null;
  adherencePct: number;
  takenCount: number;
  totalCount: number;
  onTakeDose: (medId: string) => Promise<void>;
  onPreviewReminder: (target: ReminderTarget) => void;
  onOpenRoutineTab: () => void;
}

export function LiveDoseBanner({
  schedule,
  adherencePct,
  takenCount,
  totalCount,
  onTakeDose,
  onPreviewReminder,
  onOpenRoutineTab,
}: LiveDoseBannerProps) {
  const [busyId, setBusyId] = useState<string | null>(null);

  if (!schedule) return null;

  const slotCandidates: Array<{
    slot: string;
    timeLabel: string;
    items: ScheduleCardItem[];
  }> = [
    { slot: "morning", timeLabel: "8:00 AM", items: schedule.morning },
    { slot: "afternoon", timeLabel: "1:30 PM", items: schedule.afternoon },
    { slot: "night", timeLabel: "9:30 PM", items: schedule.night },
    { slot: "sos", timeLabel: "As Needed", items: schedule.sos },
  ];

  // Pick next untaken dose, or fallback to first scheduled dose
  let nextDose: {
    item: ScheduleCardItem;
    slot: string;
    timeLabel: string;
    idx: number;
  } | null = null;

  for (const group of slotCandidates) {
    const idx = group.items.findIndex((i) => !i.taken_today);
    if (idx !== -1) {
      nextDose = {
        item: group.items[idx],
        slot: group.slot,
        timeLabel: group.timeLabel,
        idx,
      };
      break;
    }
  }
  if (!nextDose) {
    for (const group of slotCandidates) {
      if (group.items.length > 0) {
        nextDose = {
          item: group.items[0],
          slot: group.slot,
          timeLabel: group.timeLabel,
          idx: 0,
        };
        break;
      }
    }
  }

  if (!nextDose) return null;

  const ringCircumference = 2 * Math.PI * 24;
  const ringOffset = ringCircumference * (1 - adherencePct / 100);
  const badge = getCountdownBadge(nextDose.slot, nextDose.idx, nextDose.item.taken_today);
  const allComplete = totalCount > 0 && takenCount === totalCount;

  return (
    <motion.section
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      aria-label="Live Next-Dose Tracker"
      className="clinical-card mb-6 overflow-hidden border-teal-900/10 bg-gradient-to-r from-white via-white to-teal-50/40 p-4 sm:p-5"
    >
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        {/* Left: Animated Adherence Ring + Next Dose Info */}
        <div className="flex flex-wrap items-center gap-4">
          <div className="relative flex h-16 w-16 shrink-0 items-center justify-center">
            <svg className="h-16 w-16 -rotate-90" viewBox="0 0 60 60">
              <circle
                cx="30"
                cy="30"
                r="24"
                fill="none"
                stroke="#e2e8f0"
                strokeWidth="5"
              />
              <motion.circle
                cx="30"
                cy="30"
                r="24"
                fill="none"
                stroke={allComplete ? "#10b981" : "#0f766e"}
                strokeWidth="5"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                initial={{ strokeDashoffset: ringCircumference }}
                animate={{ strokeDashoffset: ringOffset }}
                transition={{ type: "spring", stiffness: 120, damping: 22 }}
                style={{
                  filter: allComplete
                    ? "drop-shadow(0 0 6px rgba(16,185,129,0.5))"
                    : "drop-shadow(0 0 4px rgba(15,118,110,0.28))",
                }}
              />
            </svg>
            <span className="absolute font-mono text-xs font-extrabold text-slate-900 tabular-nums">
              <AnimatedNumber value={adherencePct} suffix="%" />
            </span>
          </div>

          <div className="flex items-center gap-3.5">
            <Pill3DIcon
              brandName={nextDose.item.brand_name}
              slot={nextDose.slot}
              taken={nextDose.item.taken_today}
              size={48}
            />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-teal-800">
                  {allComplete ? "Daily Routine Complete" : "Next Scheduled Dose"}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-bold ${
                    badge.urgent
                      ? "animate-gentle-breathe bg-amber-100 text-amber-900"
                      : allComplete
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-slate-100 text-slate-700"
                  }`}
                >
                  <Clock className="h-3 w-3" />
                  {badge.label}
                </span>
              </div>

              <div className="mt-1 flex flex-wrap items-baseline gap-2">
                <h3 className="text-base font-extrabold text-slate-900 sm:text-lg">
                  {nextDose.item.brand_name}
                </h3>
                <span className="text-xs font-semibold text-teal-700">
                  {nextDose.item.salt_display || "Verified salt"}
                </span>
                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700">
                  {getFoodInstructionLabel(nextDose.item.food_timing, nextDose.slot)}
                </span>
                <span className="font-mono text-xs font-medium text-slate-500">
                  {takenCount}/{totalCount} taken today
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Tactile Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <motion.button
            type="button"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.985 }}
            onClick={() =>
              onPreviewReminder({
                item: nextDose!.item,
                slot: nextDose!.slot,
                slotTimeLabel: nextDose!.timeLabel,
              })
            }
            className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-amber-300/80 bg-amber-50/90 px-3.5 text-xs font-bold text-amber-900 transition-colors hover:bg-amber-100"
          >
            <BellRing className="h-3.5 w-3.5 text-amber-700" />
            <span>Voice Reminder</span>
          </motion.button>

          {!nextDose.item.taken_today ? (
            <motion.button
              type="button"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.985 }}
              disabled={busyId === nextDose.item.id}
              onClick={async () => {
                setBusyId(nextDose!.item.id);
                try {
                  await onTakeDose(nextDose!.item.id);
                } finally {
                  setBusyId(null);
                }
              }}
              className="flex min-h-[42px] items-center gap-1.5 rounded-xl bg-gradient-to-b from-teal-700 to-emerald-700 px-4 text-xs font-bold text-white shadow-[0_4px_12px_-2px_rgba(15,118,110,0.4)] transition-all hover:from-teal-600 hover:to-emerald-600 disabled:opacity-60"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>{busyId === nextDose.item.id ? "Saving..." : "Take Dose"}</span>
            </motion.button>
          ) : (
            <span className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-emerald-50 px-3.5 text-xs font-bold text-emerald-800">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              All Doses Logged
            </span>
          )}

          <button
            type="button"
            onClick={onOpenRoutineTab}
            className="flex min-h-[42px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 transition-colors hover:border-teal-300 hover:text-teal-800"
          >
            <span>Full Routine</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </motion.section>
  );
}
