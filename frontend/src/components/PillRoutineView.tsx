import { useState, type ReactNode } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  Moon,
  Pill,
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

interface PillRoutineViewProps {
  schedule: ProfileScheduleResponse | null;
  language: SupportedLanguage;
  loading: boolean;
  onToggleTaken: (medId: string) => Promise<void>;
  onDeleteMed: (medId: string) => Promise<void>;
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
}: PillRoutineViewProps) {
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [fallbackNotes, setFallbackNotes] = useState<Record<string, string>>({});
  const [busyMedId, setBusyMedId] = useState<string | null>(null);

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
    subtitle: string;
    icon: ReactNode;
    accent: string;
    items: ScheduleCardItem[];
  }> = [
    {
      key: "morning",
      title: "Morning",
      subtitle: "Breakfast",
      icon: <Sun className="h-5 w-5 text-amber-600" />,
      accent: "border-t-4 border-t-amber-500",
      items: schedule.morning,
    },
    {
      key: "afternoon",
      title: "Afternoon",
      subtitle: "Lunch",
      icon: <Sunset className="h-5 w-5 text-orange-600" />,
      accent: "border-t-4 border-t-orange-500",
      items: schedule.afternoon,
    },
    {
      key: "night",
      title: "Night",
      subtitle: "Dinner",
      icon: <Moon className="h-5 w-5 text-indigo-600" />,
      accent: "border-t-4 border-t-indigo-500",
      items: schedule.night,
    },
    {
      key: "sos",
      title: "SOS",
      subtitle: "As Needed",
      icon: <Pill className="h-5 w-5 text-teal-700" />,
      accent: "border-t-4 border-t-teal-600",
      items: schedule.sos,
    },
  ];

  const scheduledItems = [
    ...schedule.morning,
    ...schedule.afternoon,
    ...schedule.night,
  ];
  const uniqueMedIds = new Set(scheduledItems.map((i) => i.id));
  const takenMedIds = new Set(
    scheduledItems.filter((i) => i.taken_today).map((i) => i.id)
  );
  const adherencePct =
    uniqueMedIds.size > 0
      ? Math.round((takenMedIds.size / uniqueMedIds.size) * 100)
      : 100;
  const ringCircumference = 2 * Math.PI * 20;
  const ringOffset = ringCircumference * (1 - adherencePct / 100);

  const allEnglishFallback = buckets
    .flatMap((b) => b.items.map((it) => buildEnglishFallback(b.key, it)))
    .join(" ");

  return (
    <div className="space-y-6">
      {/* Header + Progress Ring + Listen All Button */}
      <div className="clinical-card flex flex-wrap items-center justify-between gap-4 p-5">
        <div className="flex items-center gap-4">
          <div className="relative flex h-14 w-14 shrink-0 items-center justify-center">
            <svg className="h-14 w-14 -rotate-90" viewBox="0 0 48 48">
              <circle
                cx="24"
                cy="24"
                r="20"
                fill="none"
                stroke="#e2e8f0"
                strokeWidth="4.5"
              />
              <circle
                cx="24"
                cy="24"
                r="20"
                fill="none"
                stroke="#0f766e"
                strokeWidth="4.5"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
                className="transition-all duration-500"
              />
            </svg>
            <span className="absolute text-xs font-extrabold text-slate-900 tabular-nums">
              {adherencePct}%
            </span>
          </div>

          <div>
            <h2 className="text-xl font-extrabold text-slate-900">
              {schedule.profile_name}&apos;s Daily Pill Routine
            </h2>
            <p className="text-xs font-semibold text-teal-800 tabular-nums">
              {takenMedIds.size} of {uniqueMedIds.size} Doses Taken Today •{" "}
              {language.toUpperCase()} Neural Voice Ready
            </p>
            {fallbackNotes["all"] && (
              <p className="mt-1 text-xs font-semibold text-amber-800">
                {fallbackNotes["all"]}
              </p>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() =>
            handleSpeak(
              "all",
              schedule.full_routine_voice_text,
              allEnglishFallback || schedule.full_routine_voice_text
            )
          }
          className="flex min-h-[48px] items-center gap-2.5 rounded-xl bg-teal-700 px-5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-teal-800"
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
        </button>
      </div>

      {/* 4 Time-of-Day Buckets */}
      <div className="grid gap-5 md:grid-cols-2">
        {buckets.map((bucket) => (
          <section
            key={bucket.key}
            className={`clinical-card ${bucket.accent} p-5`}
          >
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                {bucket.icon}
                <div>
                  <h3 className="text-lg font-extrabold text-slate-900">
                    {bucket.title}
                  </h3>
                  <p className="text-xs font-medium text-slate-500">
                    {bucket.subtitle}
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-slate-100 px-3 py-0.5 text-xs font-bold text-slate-700 tabular-nums">
                {bucket.items.length}
              </span>
            </div>

            {bucket.items.length === 0 ? (
              <p className="py-4 text-sm text-slate-400">
                No medicines scheduled in this slot.
              </p>
            ) : (
              <div className="space-y-3">
                {bucket.items.map((item) => {
                  const isBeforeFood = item.food_timing === "BEFORE_FOOD";
                  const cardSpeakId = `${bucket.key}-${item.id}`;
                  const isSpeaking = speakingId === cardSpeakId;

                  return (
                    <div
                      key={cardSpeakId}
                      className={`rounded-xl border p-4 transition-colors ${
                        item.taken_today
                          ? "border-emerald-200 bg-emerald-50/50"
                          : "border-slate-200/80 bg-slate-50/70"
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <h4
                            className={`text-lg font-extrabold ${
                              item.taken_today
                                ? "text-emerald-950 line-through decoration-emerald-500/60"
                                : "text-slate-900"
                            }`}
                          >
                            {item.brand_name}
                          </h4>
                          <p className="text-xs font-semibold text-teal-700">
                            {item.salt_display || "Salt pending verification"}
                          </p>
                        </div>

                        <span className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-extrabold text-slate-900 tabular-nums">
                          {item.dose_count} Tablet
                          {item.dose_count !== 1 ? "s" : ""}
                        </span>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`rounded-lg border px-2.5 py-1 text-xs font-extrabold ${
                            isBeforeFood
                              ? "border-amber-300 bg-amber-100 text-amber-950"
                              : "border-emerald-300 bg-emerald-100 text-emerald-950"
                          }`}
                        >
                          {isBeforeFood
                            ? "Before Food (Empty Stomach)"
                            : item.food_timing === "ANY"
                            ? "Any Time"
                            : "After Food"}
                        </span>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busyMedId === item.id}
                            onClick={async () => {
                              setBusyMedId(item.id);
                              try {
                                await onToggleTaken(item.id);
                              } finally {
                                setBusyMedId(null);
                              }
                            }}
                            className={`flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 text-xs font-bold transition-colors ${
                              item.taken_today
                                ? "border-emerald-600 bg-emerald-600 text-white"
                                : "border-slate-300 bg-white text-slate-700 hover:border-emerald-500 hover:text-emerald-800"
                            }`}
                          >
                            {item.taken_today ? (
                              <>
                                <CheckCircle2 className="h-4 w-4" />
                                <span>Taken</span>
                              </>
                            ) : (
                              <>
                                <Circle className="h-4 w-4" />
                                <span>Mark Taken</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              handleSpeak(
                                cardSpeakId,
                                item.voice_text,
                                buildEnglishFallback(bucket.key, item)
                              )
                            }
                            className={`flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 text-xs font-bold transition-colors ${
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
                            className="flex min-h-[40px] w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-400 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700"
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
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
