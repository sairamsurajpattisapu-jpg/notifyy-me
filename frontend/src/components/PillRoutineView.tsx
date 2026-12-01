import { useEffect, useRef, useState, type ReactNode } from "react";
import confetti from "canvas-confetti";
import { motion } from "motion/react";
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Clock,
  Moon,
  Pill,
  RotateCcw,
  Sun,
  Sunset,
  Trash2,
  Volume2,
  VolumeX,
} from "lucide-react";
import type {
  ProfileScheduleResponse,
  ScheduleCardItem,
  SupportedLanguage,
} from "../types/dawalens";
import { speakVoiceGuide, stopVoiceGuide } from "../utils/voiceGuide";
import { AnimatedNumber } from "./AnimatedNumber";
import {
  getCountdownBadge,
  getFoodInstructionLabel,
  Pill3DIcon,
} from "./PillArtwork";
import type { ReminderTarget } from "./PillReminderModal";

interface PillRoutineViewProps {
  schedule: ProfileScheduleResponse | null;
  language: SupportedLanguage;
  loading: boolean;
  onToggleTaken: (medId: string) => Promise<void>;
  onDeleteMed: (medId: string) => Promise<void>;
  onPreviewReminder?: (target: ReminderTarget) => void;
}

function buildEnglishFallback(slot: string, item: ScheduleCardItem): string {
  const foodEn =
    item.food_timing === "BEFORE_FOOD"
      ? "before food on an empty stomach"
      : item.food_timing === "ANY"
      ? "at any time"
      : "after food";
  const slotEn = slot === "sos" ? "when needed" : `in the ${slot}`;
  return `Take ${item.dose_count} tablet of ${item.brand_name} ${slotEn}, ${foodEn}.`;
}

function EqualizerBars() {
  return (
    <span className="inline-flex h-4 items-end gap-0.5" aria-hidden="true">
      <span className="w-0.5 animate-pulse bg-current" style={{ height: "60%" }} />
      <span className="w-0.5 animate-bounce bg-current" style={{ height: "100%" }} />
      <span className="w-0.5 animate-pulse bg-current" style={{ height: "75%" }} />
    </span>
  );
}

export function PillRoutineView({
  schedule,
  language,
  loading,
  onToggleTaken,
  onDeleteMed,
  onPreviewReminder,
}: PillRoutineViewProps) {
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [fallbackNotes, setFallbackNotes] = useState<Record<string, string>>({});
  const [busyMedId, setBusyMedId] = useState<string | null>(null);
  const [takenTimestamps, setTakenTimestamps] = useState<Record<string, string>>({});
  const prevAdherenceRef = useRef<number>(0);

  const scheduledItems = schedule
    ? [...schedule.morning, ...schedule.afternoon, ...schedule.night]
    : [];
  const uniqueMedIds = new Set(scheduledItems.map((i) => i.id));
  const takenMedIds = new Set(
    scheduledItems.filter((i) => i.taken_today).map((i) => i.id)
  );
  const adherencePct =
    uniqueMedIds.size > 0
      ? Math.round((takenMedIds.size / uniqueMedIds.size) * 100)
      : 100;

  useEffect(() => {
    if (
      uniqueMedIds.size > 0 &&
      adherencePct === 100 &&
      prevAdherenceRef.current < 100
    ) {
      confetti({
        particleCount: 55,
        spread: 65,
        origin: { y: 0.65 },
        colors: ["#0F766E", "#10B981", "#F59E0B"],
      });
    }
    prevAdherenceRef.current = adherencePct;
  }, [adherencePct, uniqueMedIds.size]);

  const handleSpeak = async (
    id: string,
    text: string,
    fallbackEnglishText?: string
  ) => {
    if (speakingId === id) {
      stopVoiceGuide();
      setSpeakingId(null);
      return;
    }
    setSpeakingId(id);
    const res = await speakVoiceGuide(text, language, {
      fallbackEnglishText,
      onEnd: () => setSpeakingId((cur) => (cur === id ? null : cur)),
    });
    if (res.usedFallbackEnglish && res.fallbackReason) {
      setFallbackNotes((prev) => ({ ...prev, [id]: res.fallbackReason! }));
    } else {
      setFallbackNotes((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    }
  };

  const handleTakeToggle = async (item: ScheduleCardItem) => {
    setBusyMedId(item.id);
    try {
      await onToggleTaken(item.id);
      if (!item.taken_today) {
        const nowStr = new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        });
        setTakenTimestamps((prev) => ({ ...prev, [item.id]: nowStr }));
      }
    } finally {
      setBusyMedId(null);
    }
  };

  if (loading) {
    return (
      <div className="clinical-card p-10 text-center text-base font-semibold text-slate-500">
        Loading daily pill routine...
      </div>
    );
  }

  if (!schedule) {
    return (
      <div className="clinical-card p-10 text-center text-base font-semibold text-slate-500">
        Select a family profile to view their daily pill routine.
      </div>
    );
  }

  const buckets: Array<{
    key: string;
    title: string;
    timeLabel: string;
    subtitle: string;
    icon: ReactNode;
    dotColor: string;
    items: ScheduleCardItem[];
  }> = [
    {
      key: "morning",
      title: "Morning",
      timeLabel: "8:00 AM",
      subtitle: "Breakfast Window",
      icon: <Sun className="h-5 w-5 text-amber-600" />,
      dotColor: "bg-amber-500",
      items: schedule.morning,
    },
    {
      key: "afternoon",
      title: "Afternoon",
      timeLabel: "1:30 PM",
      subtitle: "Lunch Window",
      icon: <Sunset className="h-5 w-5 text-orange-600" />,
      dotColor: "bg-orange-500",
      items: schedule.afternoon,
    },
    {
      key: "sos",
      title: "Evening & SOS",
      timeLabel: "6:00 PM / PRN",
      subtitle: "Evening or As Needed",
      icon: <Pill className="h-5 w-5 text-teal-700" />,
      dotColor: "bg-teal-600",
      items: schedule.sos,
    },
    {
      key: "night",
      title: "Night",
      timeLabel: "9:30 PM",
      subtitle: "Bedtime / Dinner",
      icon: <Moon className="h-5 w-5 text-indigo-600" />,
      dotColor: "bg-indigo-500",
      items: schedule.night,
    },
  ];

  const ringCircumference = 2 * Math.PI * 26;
  const ringOffset = ringCircumference * (1 - adherencePct / 100);

  const allEnglishFallback = buckets
    .flatMap((b) => b.items.map((it) => buildEnglishFallback(b.key, it)))
    .join(" ");

  return (
    <div className="space-y-6">
      {/* Hero Adherence Header + Progress Ring + Listen All Button */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="clinical-card flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6"
      >
        <div className="flex items-center gap-4">
          <div className="relative flex h-16 w-16 shrink-0 items-center justify-center">
            <svg className="h-16 w-16 -rotate-90" viewBox="0 0 64 64">
              <circle
                cx="32"
                cy="32"
                r="26"
                fill="none"
                stroke="#e2e8f0"
                strokeWidth="5.5"
              />
              <motion.circle
                cx="32"
                cy="32"
                r="26"
                fill="none"
                stroke={adherencePct === 100 ? "#10b981" : "#0f766e"}
                strokeWidth="5.5"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                initial={{ strokeDashoffset: ringCircumference }}
                animate={{ strokeDashoffset: ringOffset }}
                transition={{ type: "spring", stiffness: 120, damping: 22 }}
                style={{
                  filter:
                    adherencePct === 100
                      ? "drop-shadow(0 0 7px rgba(16,185,129,0.45))"
                      : "drop-shadow(0 0 4px rgba(15,118,110,0.28))",
                }}
              />
            </svg>
            <span className="absolute font-mono text-xs font-extrabold text-slate-900 tabular-nums">
              <AnimatedNumber value={adherencePct} suffix="%" />
            </span>
          </div>

          <div>
            <h2 className="text-xl font-extrabold text-slate-900">
              {schedule.profile_name}&apos;s Daily Pill Routine
            </h2>
            <p className="mt-0.5 text-xs font-semibold text-teal-800 tabular-nums">
              <AnimatedNumber value={takenMedIds.size} /> of{" "}
              <AnimatedNumber value={uniqueMedIds.size} /> Doses Taken Today •{" "}
              <span className="font-mono">{language.toUpperCase()}</span> Neural
              Voice Ready
            </p>
            {fallbackNotes["all"] && (
              <p className="mt-1 text-xs font-semibold text-amber-800">
                {fallbackNotes["all"]}
              </p>
            )}
          </div>
        </div>

        <motion.button
          type="button"
          whileHover={{ y: -1 }}
          whileTap={{ scale: 0.985 }}
          onClick={() =>
            handleSpeak(
              "all",
              schedule.full_routine_voice_text,
              allEnglishFallback || schedule.full_routine_voice_text
            )
          }
          className="flex min-h-[48px] items-center gap-2.5 rounded-xl bg-gradient-to-b from-teal-700 to-teal-800 px-5 text-sm font-bold text-white shadow-[0_4px_14px_-2px_rgba(15,118,110,0.4)] transition-all hover:from-teal-600 hover:to-teal-700"
        >
          {speakingId === "all" ? (
            <>
              <EqualizerBars />
              <VolumeX className="h-5 w-5" />
              <span>Stop Voice Guide</span>
            </>
          ) : (
            <>
              <Volume2 className="h-5 w-5" />
              <span>Listen Full Routine ({language.toUpperCase()})</span>
            </>
          )}
        </motion.button>
      </motion.div>

      {/* Interactive Vertical Progress Timeline */}
      <div className="relative pl-6 sm:pl-8">
        {/* Vertical Track */}
        <div
          aria-hidden="true"
          className="absolute bottom-4 left-2.5 top-4 w-1 overflow-hidden rounded-full bg-slate-200/90 sm:left-3.5"
        >
          <motion.div
            className="w-full rounded-full bg-gradient-to-b from-emerald-500 via-teal-600 to-teal-700"
            initial={{ height: "0%" }}
            animate={{ height: `${adherencePct}%` }}
            transition={{ type: "spring", stiffness: 110, damping: 24 }}
          />
        </div>

        <div className="space-y-5">
          {buckets.map((bucket, bIdx) => {
            const slotTotal = bucket.items.length;
            const slotTaken = bucket.items.filter((i) => i.taken_today).length;
            const slotComplete = slotTotal > 0 && slotTaken === slotTotal;

            return (
              <motion.section
                key={bucket.key}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: bIdx * 0.04, duration: 0.3 }}
                className="clinical-card relative p-5"
              >
                {/* Timeline Node Dot */}
                <span
                  aria-hidden="true"
                  className={`absolute -left-[22px] top-6 flex h-4 w-4 items-center justify-center rounded-full ring-4 ring-[#F6F7F5] sm:-left-[26px] ${
                    slotComplete ? "bg-emerald-500" : bucket.dotColor
                  }`}
                >
                  {slotComplete && (
                    <span className="h-1.5 w-1.5 rounded-full bg-white" />
                  )}
                </span>

                <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-50">
                      {bucket.icon}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-extrabold text-slate-900 sm:text-lg">
                          {bucket.title}
                        </h3>
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-700">
                          {bucket.timeLabel}
                        </span>
                      </div>
                      <p className="text-xs font-medium text-slate-500">
                        {bucket.subtitle}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 font-mono text-xs font-bold tabular-nums ${
                      slotComplete
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {slotTaken}/{slotTotal} taken
                  </span>
                </div>

                {bucket.items.length === 0 ? (
                  <p className="py-3 text-sm text-slate-400">
                    No medicines scheduled in this slot.
                  </p>
                ) : (
                  <div className="grid gap-3 lg:grid-cols-2">
                    {bucket.items.map((item, idx) => {
                      const isBeforeFood = item.food_timing === "BEFORE_FOOD";
                      const cardSpeakId = `${bucket.key}-${item.id}`;
                      const isSpeaking = speakingId === cardSpeakId;
                      const countdown = getCountdownBadge(
                        bucket.key,
                        idx,
                        item.taken_today
                      );
                      const takenTime = takenTimestamps[item.id] || "08:12 AM";

                      return (
                        <motion.div
                          key={cardSpeakId}
                          layout
                          whileHover={{ y: -2 }}
                          className={`rounded-2xl border p-4 transition-colors ${
                            item.taken_today
                              ? "border-emerald-200/90 bg-emerald-50/45"
                              : "border-slate-200/80 bg-slate-50/55 hover:border-teal-200 hover:bg-white"
                          }`}
                        >
                          <div className="flex items-start gap-3.5">
                            <Pill3DIcon
                              brandName={item.brand_name}
                              slot={bucket.key}
                              taken={item.taken_today}
                              size={46}
                            />

                            <div className="min-w-0 flex-1">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <h4
                                    className={`truncate text-base font-extrabold sm:text-lg ${
                                      item.taken_today
                                        ? "text-emerald-950"
                                        : "text-slate-900"
                                    }`}
                                  >
                                    {item.brand_name}
                                  </h4>
                                  <p className="truncate text-xs font-semibold text-teal-700">
                                    {item.salt_display || "Salt pending verification"}
                                  </p>
                                </div>

                                <span className="shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs font-extrabold text-slate-900 tabular-nums">
                                  {item.dose_count} Tab
                                  {item.dose_count !== 1 ? "s" : ""}
                                </span>
                              </div>

                              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`rounded-lg border px-2 py-0.5 text-[11px] font-bold ${
                                    isBeforeFood
                                      ? "border-amber-200 bg-amber-50 text-amber-900"
                                      : "border-emerald-200 bg-emerald-50 text-emerald-900"
                                  }`}
                                >
                                  {getFoodInstructionLabel(
                                    item.food_timing,
                                    bucket.key
                                  )}
                                </span>

                                <span
                                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 font-mono text-[11px] font-bold ${
                                    item.taken_today
                                      ? "bg-emerald-100 text-emerald-800"
                                      : countdown.urgent
                                      ? "animate-gentle-breathe bg-amber-100 text-amber-900"
                                      : "bg-slate-100 text-slate-600"
                                  }`}
                                >
                                  <Clock className="h-3 w-3" />
                                  {item.taken_today
                                    ? `Taken at ${takenTime}`
                                    : countdown.label}
                                </span>
                              </div>
                            </div>
                          </div>

                          {/* Card Action Row */}
                          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/60 pt-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <motion.button
                                type="button"
                                whileTap={{ scale: 0.97 }}
                                disabled={busyMedId === item.id}
                                onClick={() => handleTakeToggle(item)}
                                className={`flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3.5 text-xs font-bold transition-all ${
                                  item.taken_today
                                    ? "border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-50"
                                    : "border-teal-700 bg-teal-700 text-white shadow-sm hover:bg-teal-800"
                                }`}
                              >
                                {item.taken_today ? (
                                  <>
                                    <RotateCcw className="h-3.5 w-3.5" />
                                    <span>Undo</span>
                                  </>
                                ) : (
                                  <>
                                    <CheckCircle2 className="h-4 w-4" />
                                    <span>Take Dose</span>
                                  </>
                                )}
                              </motion.button>

                              {onPreviewReminder && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onPreviewReminder({
                                      item,
                                      slot: bucket.key,
                                      slotTimeLabel: bucket.timeLabel,
                                    })
                                  }
                                  className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50/80 px-3 text-xs font-bold text-amber-900 transition-colors hover:bg-amber-100"
                                >
                                  <BellRing className="h-3.5 w-3.5 text-amber-700" />
                                  <span>Voice Reminder</span>
                                </button>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  handleSpeak(
                                    cardSpeakId,
                                    item.voice_text,
                                    buildEnglishFallback(bucket.key, item)
                                  )
                                }
                                className={`flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-colors ${
                                  isSpeaking
                                    ? "border-teal-700 bg-teal-700 text-white"
                                    : "border-teal-200 bg-white text-teal-800 hover:bg-teal-50"
                                }`}
                              >
                                {isSpeaking ? (
                                  <>
                                    <EqualizerBars />
                                    <span>Stop</span>
                                  </>
                                ) : (
                                  <>
                                    <Volume2 className="h-4 w-4" />
                                    <span>Listen</span>
                                  </>
                                )}
                              </button>

                              <button
                                type="button"
                                aria-label={`Remove ${item.brand_name}`}
                                disabled={busyMedId === item.id}
                                onClick={async () => {
                                  setBusyMedId(item.id);
                                  try {
                                    await onDeleteMed(item.id);
                                  } finally {
                                    setBusyMedId(null);
                                  }
                                }}
                                className="flex min-h-[40px] w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-400 transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </div>

                          {fallbackNotes[cardSpeakId] && (
                            <p className="mt-2 text-xs font-semibold text-amber-800">
                              {fallbackNotes[cardSpeakId]}
                            </p>
                          )}

                          {item.needs_verification && (
                            <div className="mt-2 flex items-center gap-1.5 text-xs font-bold text-amber-900">
                              <AlertTriangle className="h-4 w-4 text-amber-600" />
                              <span>Flagged for pharmacist / doctor check</span>
                            </div>
                          )}
                        </motion.div>
                      );
                    })}
                  </div>
                )}
              </motion.section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
