import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  BellRing,
  CheckCircle2,
  Clock,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type { ScheduleCardItem, SupportedLanguage } from "../types/dawalens";
import { speakVoiceGuide, stopVoiceGuide } from "../utils/voiceGuide";
import {
  formatReminderSpeech,
  getFoodInstructionLabel,
  Pill3DIcon,
} from "./PillArtwork";

export interface ReminderTarget {
  item: ScheduleCardItem;
  slot: string;
  slotTimeLabel: string;
}

interface PillReminderModalProps {
  target: ReminderTarget | null;
  profileName: string;
  language: SupportedLanguage;
  onClose: () => void;
  onMarkTaken: (medId: string) => Promise<void>;
  onSnooze: (brandName: string) => void;
}

export function PillReminderModal({
  target,
  profileName,
  language,
  onClose,
  onMarkTaken,
  onSnooze,
}: PillReminderModalProps) {
  const [speaking, setSpeaking] = useState(false);
  const [busy, setBusy] = useState(false);

  const speechText = target
    ? formatReminderSpeech(
        profileName,
        target.slot,
        target.item.brand_name,
        target.item.food_timing
      )
    : "";

  const triggerVoice = () => {
    if (!target) return;
    setSpeaking(true);
    const primaryText =
      language === "en" ? speechText : target.item.voice_text || speechText;
    speakVoiceGuide(primaryText, language, {
      fallbackEnglishText: speechText,
      onEnd: () => setSpeaking(false),
    });
  };

  useEffect(() => {
    if (!target) {
      stopVoiceGuide();
      setSpeaking(false);
      return;
    }
    triggerVoice();
    return () => {
      stopVoiceGuide();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target?.item.id, target?.slot]);

  return (
    <AnimatePresence>
      {target && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Live Pill Reminder"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 12 }}
            transition={{ type: "spring", stiffness: 360, damping: 28 }}
            className="relative w-full max-w-md overflow-hidden rounded-[24px] border border-slate-900/10 bg-white p-6 shadow-[0_24px_60px_-12px_rgba(15,23,42,0.28)]"
          >
            {/* Top accent bar */}
            <div className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-teal-600 via-emerald-500 to-amber-500" />

            <button
              type="button"
              onClick={() => {
                stopVoiceGuide();
                onClose();
              }}
              aria-label="Dismiss reminder"
              className="absolute right-4 top-4 flex min-h-[36px] w-9 items-center justify-center rounded-full bg-slate-100 text-slate-500 transition-colors hover:bg-slate-200 hover:text-slate-900"
            >
              <X className="h-4 w-4" />
            </button>

            {/* Ringing Bell Header */}
            <div className="flex items-center gap-3.5">
              <motion.div
                animate={{ rotate: [0, -14, 14, -10, 10, 0] }}
                transition={{ repeat: Infinity, duration: 1.6, repeatDelay: 1.2 }}
                className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-700 shadow-inner"
              >
                <BellRing className="h-6 w-6" />
              </motion.div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wide text-amber-900">
                    <span className="h-1.5 w-1.5 animate-ping rounded-full bg-amber-600" />
                    Live Dose Reminder
                  </span>
                  <span className="font-mono text-xs font-semibold text-slate-500">
                    {target.slotTimeLabel}
                  </span>
                </div>
                <h3 className="mt-1 text-lg font-extrabold text-slate-900">
                  Time for {profileName.split(" ")[0]}&apos;s Dose
                </h3>
              </div>
            </div>

            {/* Voice Script Bubble */}
            <div className="mt-4 rounded-2xl border border-teal-200/70 bg-teal-50/70 p-3.5">
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-semibold leading-relaxed text-teal-950">
                  &ldquo;{speechText}&rdquo;
                </p>
                <button
                  type="button"
                  onClick={() => {
                    if (speaking) {
                      stopVoiceGuide();
                      setSpeaking(false);
                    } else {
                      triggerVoice();
                    }
                  }}
                  aria-label={speaking ? "Mute voice" : "Replay voice"}
                  className={`flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg px-2.5 text-xs font-bold transition-colors ${
                    speaking
                      ? "bg-teal-700 text-white"
                      : "bg-white text-teal-800 shadow-sm hover:bg-teal-100"
                  }`}
                >
                  {speaking ? (
                    <>
                      <VolumeX className="h-3.5 w-3.5" />
                      <span>Stop</span>
                    </>
                  ) : (
                    <>
                      <Volume2 className="h-3.5 w-3.5" />
                      <span>Speak</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Medicine Card */}
            <div className="mt-4 flex items-center gap-3.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
              <Pill3DIcon
                brandName={target.item.brand_name}
                slot={target.slot}
                taken={target.item.taken_today}
                size={52}
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="truncate text-base font-extrabold text-slate-900">
                    {target.item.brand_name}
                  </h4>
                  <span className="shrink-0 rounded-lg border border-slate-200 bg-white px-2 py-0.5 font-mono text-xs font-bold text-slate-800">
                    {target.item.dose_count}x
                  </span>
                </div>
                <p className="truncate text-xs font-semibold text-teal-700">
                  {target.item.salt_display || "Verified Salt Composition"}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span
                    className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                      target.item.food_timing === "BEFORE_FOOD"
                        ? "bg-amber-100 text-amber-900"
                        : "bg-emerald-100 text-emerald-900"
                    }`}
                  >
                    {getFoodInstructionLabel(target.item.food_timing, target.slot)}
                  </span>
                  <span className="rounded-md bg-slate-200/70 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                    {language.toUpperCase()} Voice
                  </span>
                </div>
              </div>
            </div>

            {/* Actions */}
            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <motion.button
                type="button"
                whileTap={{ scale: 0.98 }}
                onClick={() => {
                  stopVoiceGuide();
                  onSnooze(target.item.brand_name);
                  onClose();
                }}
                className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-50"
              >
                <Clock className="h-4 w-4 text-slate-500" />
                <span>Snooze 10m</span>
              </motion.button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.98 }}
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    stopVoiceGuide();
                    if (!target.item.taken_today) {
                      await onMarkTaken(target.item.id);
                    }
                    onClose();
                  } finally {
                    setBusy(false);
                  }
                }}
                className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-emerald-600 to-teal-700 px-4 text-sm font-bold text-white shadow-[0_4px_14px_-2px_rgba(16,185,129,0.45)] transition-all hover:from-emerald-500 hover:to-teal-600 disabled:opacity-60"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>{busy ? "Logging..." : "Mark Taken Now"}</span>
              </motion.button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
