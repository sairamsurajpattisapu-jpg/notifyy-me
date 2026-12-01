import { useEffect, useMemo, useState } from "react";
import { motion } from "motion/react";
import {
  Activity,
  IndianRupee,
  Pill,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { ContinuousTabs } from "@/components/continuous-tabs";
import {
  addLabObservation,
  auditMedications,
  createProfile,
  deleteMedication,
  fetchNotifications,
  fetchProfileSchedule,
  fetchProfiles,
  fetchProfileTrends,
  fetchSandboxCases,
  ingestDocumentStream,
  toggleMedicationTaken,
  updateProfileLanguage,
  type IngestStageEvent,
} from "./api/client";
import { AddProfileModal } from "./components/AddProfileModal";
import { AnimatedNumber } from "./components/AnimatedNumber";
import { AuthScreen } from "./components/AuthScreen";
import { ConfidenceModal } from "./components/ConfidenceModal";
import { HeaderBar } from "./components/HeaderBar";
import { IntegrationsModal } from "./components/IntegrationsModal";
import { LabTrendsView } from "./components/LabTrendsView";
import { LiveAuditDrawer } from "./components/LiveAuditDrawer";
import { LiveDoseBanner } from "./components/LiveDoseBanner";
import { NotificationCenterDrawer } from "./components/NotificationCenterDrawer";
import { PhoneOnboardingModal } from "./components/PhoneOnboardingModal";
import {
  PillReminderModal,
  type ReminderTarget,
} from "./components/PillReminderModal";
import { PillRoutineView } from "./components/PillRoutineView";
import { PricingModal } from "./components/PricingModal";
import { QuickAddMedicineModal } from "./components/QuickAddMedicineModal";
import { SafetyDisclaimer } from "./components/SafetyDisclaimer";
import { ScanSafetyView } from "./components/ScanSafetyView";
import { useAuth } from "./context/AuthContext";
import type {
  BiomarkerTrendSeries,
  DocType,
  DuplicateSaltAlert,
  ExtractedBiomarkerItem,
  ExtractedMedicineItem,
  FamilyProfile,
  FamilyProfileCreatePayload,
  LabObservationCreatePayload,
  MedicationAuditResponse,
  MedicationSavingsGroup,
  NotificationItem,
  OCRBBoxItem,
  ProfileScheduleResponse,
  RapidFuzzMatchItem,
  SandboxCase,
  SupportedLanguage,
  TelemetryBreakdown,
} from "./types/dawalens";

type ActiveTab = "SCAN" | "ROUTINE" | "TRENDS";

export default function App() {
  const { user, loading: authLoading, logout } = useAuth();

  const [profiles, setProfiles] = useState<FamilyProfile[]>([]);
  const [selectedProfileId, setSelectedProfileId] = useState<string>("");
  const [language, setLanguage] = useState<SupportedLanguage>("en");
  const [activeTab, setActiveTab] = useState<ActiveTab>("SCAN");
  const [docType, setDocType] = useState<DocType>("PRESCRIPTION");

  const [sandboxCases, setSandboxCases] = useState<SandboxCase[]>([]);
  const [activeSandboxId, setActiveSandboxId] = useState<string | null>(null);
  const [liveAuditOpen, setLiveAuditOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [pricingOpen, setPricingOpen] = useState(false);
  const [addProfileOpen, setAddProfileOpen] = useState(false);
  const [quickAddMedOpen, setQuickAddMedOpen] = useState(false);
  const [phoneModalOpen, setPhoneModalOpen] = useState(false);
  const [integrationsOpen, setIntegrationsOpen] = useState(false);
  const [lastUploadedFile, setLastUploadedFile] = useState<File | null>(null);

  // Notifications state
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  // Ingestion & Audit State
  const [isIngesting, setIsIngesting] = useState(false);
  const [stageEvent, setStageEvent] = useState<IngestStageEvent | null>(null);
  const [currentDocId, setCurrentDocId] = useState<string | undefined>(undefined);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const [ocrBBoxes, setOcrBBoxes] = useState<OCRBBoxItem[]>([]);
  const [rapidfuzzMatches, setRapidfuzzMatches] = useState<
    RapidFuzzMatchItem[]
  >([]);
  const [extractedMedicines, setExtractedMedicines] = useState<
    ExtractedMedicineItem[]
  >([]);
  const [extractedBiomarkers, setExtractedBiomarkers] = useState<
    ExtractedBiomarkerItem[]
  >([]);
  const [lowConfidenceQueue, setLowConfidenceQueue] = useState<
    ExtractedMedicineItem[]
  >([]);
  const [duplicateAlerts, setDuplicateAlerts] = useState<DuplicateSaltAlert[]>(
    []
  );
  const [savingsAnalysis, setSavingsAnalysis] = useState<
    MedicationSavingsGroup[]
  >([]);
  const [totalMonthlySavings, setTotalMonthlySavings] = useState(0);
  const [telemetry, setTelemetry] = useState<TelemetryBreakdown | null>(null);
  const [extractionEngine, setExtractionEngine] = useState<string | null>(null);
  const [extractionNotice, setExtractionNotice] = useState<string | null>(null);
  const [piiRedactedCount, setPiiRedactedCount] = useState(0);

  // Routine & Trends State
  const [schedule, setSchedule] = useState<ProfileScheduleResponse | null>(
    null
  );
  const [scheduleLoading, setScheduleLoading] = useState(false);
  const [trends, setTrends] = useState<BiomarkerTrendSeries[]>([]);
  const [trendsLoading, setTrendsLoading] = useState(false);

  const [savingRoutine, setSavingRoutine] = useState(false);
  const [routineSavedBanner, setRoutineSavedBanner] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [reminderTarget, setReminderTarget] = useState<ReminderTarget | null>(
    null
  );
  const [snoozeToast, setSnoozeToast] = useState<string | null>(null);

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === selectedProfileId) || null,
    [profiles, selectedProfileId]
  );

  const refreshProfiles = async () => {
    const profList = await fetchProfiles();
    setProfiles(profList);
    return profList;
  };

  const refreshNotifications = async () => {
    try {
      const feed = await fetchNotifications();
      setNotifications(feed.items);
      setUnreadCount(feed.unread_count);
    } catch {
      // ignore background poll errors
    }
  };

  // Ctrl+K shortcut for Quick Add Medicine
  useEffect(() => {
    if (!user) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setQuickAddMedOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [user]);

  // Initial load after auth + 15s notification polling
  useEffect(() => {
    if (!user) return;
    let mounted = true;
    Promise.all([fetchProfiles(), fetchSandboxCases(), fetchNotifications()])
      .then(([profList, cases, feed]) => {
        if (!mounted) return;
        setProfiles(profList);
        setSandboxCases(cases);
        setNotifications(feed.items);
        setUnreadCount(feed.unread_count);
        if (profList.length > 0) {
          setSelectedProfileId(profList[0].id);
          setLanguage(profList[0].preferred_language || "en");
        }
      })
      .catch((err) => {
        if (!mounted) return;
        setApiError(
          `Backend connection error: ${err instanceof Error ? err.message : "offline"}`
        );
      });

    const interval = window.setInterval(() => {
      refreshNotifications();
    }, 15000);

    return () => {
      mounted = false;
      window.clearInterval(interval);
    };
  }, [user]);

  // Refresh schedule & trends when selected profile or language changes
  useEffect(() => {
    if (!user || !selectedProfileId) return;
    setScheduleLoading(true);
    fetchProfileSchedule(selectedProfileId, language)
      .then(setSchedule)
      .catch(() => {})
      .finally(() => setScheduleLoading(false));

    setTrendsLoading(true);
    fetchProfileTrends(selectedProfileId)
      .then((res) => setTrends(res.series))
      .catch(() => {})
      .finally(() => setTrendsLoading(false));
  }, [user, selectedProfileId, language]);

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-base font-bold text-slate-600">
        Loading Notifyy Me Vault...
      </div>
    );
  }

  if (!user) {
    return <AuthScreen />;
  }

  const handleSelectProfile = (id: string) => {
    setSelectedProfileId(id);
    const found = profiles.find((p) => p.id === id);
    if (found?.preferred_language) {
      setLanguage(found.preferred_language);
    }
  };

  const handleChangeLanguage = (lang: SupportedLanguage) => {
    setLanguage(lang);
    if (selectedProfileId) {
      updateProfileLanguage(selectedProfileId, lang).catch(() => {});
    }
  };

  const handleCreateProfile = async (payload: FamilyProfileCreatePayload) => {
    const created = await createProfile(payload);
    await refreshProfiles();
    setSelectedProfileId(created.id);
    setLanguage(created.preferred_language || "en");
  };

  const handleUploadFile = async (file: File) => {
    if (!selectedProfileId) {
      setApiError("No family profile selected.");
      return;
    }
    setApiError(null);
    setActiveSandboxId(null);
    setLastUploadedFile(file);
    setRoutineSavedBanner(false);
    setExtractionNotice(null);
    setIsIngesting(true);
    setStageEvent({
      stage: "PREPROCESS",
      status: "running",
      message: "Uploading document...",
    });

    if (file.type.startsWith("image/")) {
      setPreviewImageUrl(URL.createObjectURL(file));
    } else {
      setPreviewImageUrl(null);
    }

    try {
      const result = await ingestDocumentStream(
        file,
        selectedProfileId,
        docType,
        setStageEvent
      );
      setCurrentDocId(result.document_id);
      setOcrBBoxes(result.ocr_bboxes);
      setRapidfuzzMatches(result.rapidfuzz_matches || []);
      setExtractedMedicines(result.extracted_medicines);
      setExtractedBiomarkers(result.extracted_biomarkers);
      setDuplicateAlerts(result.duplicate_alerts);
      setSavingsAnalysis(result.savings_analysis);
      setTelemetry(result.telemetry_ms);
      setExtractionEngine(result.extraction_engine || null);
      setExtractionNotice(result.extraction_notice || null);
      setPiiRedactedCount(result.pii_redacted_count);

      const total = result.savings_analysis.reduce(
        (acc, g) =>
          acc +
          Math.max(
            0,
            ...g.alternatives.map((a) => a.estimated_monthly_savings_inr)
          ),
        0
      );
      setTotalMonthlySavings(total);

      if (result.low_confidence_items.length > 0) {
        setLowConfidenceQueue(result.low_confidence_items);
      }
      if (result.doc_type === "LAB_REPORT") {
        const updatedTrends = await fetchProfileTrends(selectedProfileId);
        setTrends(updatedTrends.series);
        setActiveTab("TRENDS");
      }
      await refreshNotifications();
    } catch (err) {
      setApiError(err instanceof Error ? err.message : "Ingestion failed");
    } finally {
      setIsIngesting(false);
      setStageEvent(null);
    }
  };

  const handleRunSandboxCase = (sc: SandboxCase) => {
    setApiError(null);
    setActiveSandboxId(sc.case_id);
    setRoutineSavedBanner(false);
    const matchingProfile = profiles.find(
      (p) => p.relation.toLowerCase() === sc.target_relation.toLowerCase()
    );
    if (matchingProfile) {
      setSelectedProfileId(matchingProfile.id);
      setLanguage(matchingProfile.preferred_language || "en");
    }

    setDocType(sc.doc_type);
    setPreviewImageUrl(sc.preview_image_svg || null);
    setOcrBBoxes(sc.ocr_bboxes);
    setRapidfuzzMatches(sc.rapidfuzz_matches || []);
    setExtractedMedicines(sc.extracted_medicines);
    setExtractedBiomarkers(sc.extracted_biomarkers);
    setDuplicateAlerts(sc.duplicate_alerts);
    setSavingsAnalysis(sc.savings_analysis);
    setTotalMonthlySavings(sc.total_monthly_savings_inr);
    setTelemetry(sc.telemetry_ms);
    setExtractionEngine("clinical-benchmark");
    setExtractionNotice(null);
    setPiiRedactedCount(2);

    const lowConf = sc.extracted_medicines.filter((m) => m.confidence < 0.8);
    if (lowConf.length > 0) {
      setLowConfidenceQueue(lowConf);
      setActiveTab("SCAN");
    } else if (sc.doc_type === "LAB_REPORT" && sc.lab_trends.length > 0) {
      setTrends(sc.lab_trends);
      setActiveTab("TRENDS");
    } else {
      setActiveTab("SCAN");
    }
  };

  const handleConfirmLowConfidence = async (
    verifiedLowItems: ExtractedMedicineItem[]
  ) => {
    const merged = extractedMedicines.map((item) => {
      if (item.confidence < 0.8) {
        const replacement = verifiedLowItems.shift();
        return replacement || { ...item, confidence: 0.85 };
      }
      return item;
    });
    setExtractedMedicines(merged);
    setLowConfidenceQueue([]);

    if (selectedProfileId) {
      try {
        const auditRes = await auditMedications(
          selectedProfileId,
          merged,
          currentDocId
        );
        setDuplicateAlerts(auditRes.duplicate_alerts);
        setSavingsAnalysis(auditRes.savings_analysis);
        setTotalMonthlySavings(auditRes.total_monthly_savings_inr);
        setRoutineSavedBanner(true);
        const [sched] = await Promise.all([
          fetchProfileSchedule(selectedProfileId, language),
          refreshProfiles(),
          refreshNotifications(),
        ]);
        setSchedule(sched);
      } catch (err) {
        setApiError(
          err instanceof Error ? err.message : "Could not audit verified items"
        );
      }
    }
  };

  const handleSaveToRoutine = async () => {
    if (!selectedProfileId || extractedMedicines.length === 0) return;
    setSavingRoutine(true);
    setApiError(null);
    try {
      const res = await auditMedications(
        selectedProfileId,
        extractedMedicines,
        currentDocId
      );
      setDuplicateAlerts(res.duplicate_alerts);
      setSavingsAnalysis(res.savings_analysis);
      setTotalMonthlySavings(res.total_monthly_savings_inr);
      setRoutineSavedBanner(true);
      const [sched] = await Promise.all([
        fetchProfileSchedule(selectedProfileId, language),
        refreshProfiles(),
        refreshNotifications(),
      ]);
      setSchedule(sched);
    } catch (err) {
      setApiError(
        err instanceof Error ? err.message : "Failed to save routine"
      );
    } finally {
      setSavingRoutine(false);
    }
  };

  const handleQuickMedAdded = async (auditRes: MedicationAuditResponse) => {
    setDuplicateAlerts(auditRes.duplicate_alerts);
    setSavingsAnalysis(auditRes.savings_analysis);
    if (auditRes.total_monthly_savings_inr > 0) {
      setTotalMonthlySavings(auditRes.total_monthly_savings_inr);
    }
    if (selectedProfileId) {
      const [sched] = await Promise.all([
        fetchProfileSchedule(selectedProfileId, language),
        refreshProfiles(),
        refreshNotifications(),
      ]);
      setSchedule(sched);
    }
  };

  const handleToggleTaken = async (medId: string) => {
    await toggleMedicationTaken(medId);
    if (selectedProfileId) {
      const sched = await fetchProfileSchedule(selectedProfileId, language);
      setSchedule(sched);
    }
  };

  const handleDeleteMed = async (medId: string) => {
    await deleteMedication(medId);
    if (selectedProfileId) {
      const [sched] = await Promise.all([
        fetchProfileSchedule(selectedProfileId, language),
        refreshProfiles(),
      ]);
      setSchedule(sched);
    }
  };

  const handleAddObservation = async (payload: LabObservationCreatePayload) => {
    if (!selectedProfileId) return;
    const res = await addLabObservation(selectedProfileId, payload);
    setTrends(res.series);
    await refreshNotifications();
  };

  const handlePreviewNextReminder = () => {
    if (!schedule) return;
    const groups = [
      { slot: "morning", label: "8:00 AM", items: schedule.morning },
      { slot: "afternoon", label: "1:30 PM", items: schedule.afternoon },
      { slot: "night", label: "9:30 PM", items: schedule.night },
      { slot: "sos", label: "As Needed", items: schedule.sos },
    ];
    for (const g of groups) {
      const next = g.items.find((i) => !i.taken_today);
      if (next) {
        setReminderTarget({ item: next, slot: g.slot, slotTimeLabel: g.label });
        return;
      }
    }
    for (const g of groups) {
      if (g.items.length > 0) {
        setReminderTarget({
          item: g.items[0],
          slot: g.slot,
          slotTimeLabel: g.label,
        });
        return;
      }
    }
  };

  const handleSnoozeReminder = (brandName: string) => {
    setSnoozeToast(`Snoozed ${brandName} reminder for 10 minutes.`);
    window.setTimeout(() => setSnoozeToast(null), 4000);
  };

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
  const activeMedCount = activeProfile?.active_med_count ?? uniqueMedIds.size;
  const driftCount = trends.filter(
    (t) => t.status === "WATCHLIST_DRIFT" || t.status === "OUT_OF_RANGE"
  ).length;
  const telemetryCount = ocrBBoxes.length + rapidfuzzMatches.length;

  return (
    <div className="flex min-h-screen flex-col text-slate-900">
      <HeaderBar
        user={user}
        onLogout={logout}
        profiles={profiles}
        selectedProfileId={selectedProfileId}
        onSelectProfile={handleSelectProfile}
        onOpenAddProfile={() => setAddProfileOpen(true)}
        onOpenQuickAddMed={() => setQuickAddMedOpen(true)}
        language={language}
        onChangeLanguage={handleChangeLanguage}
        liveAuditOpen={liveAuditOpen}
        onToggleLiveAudit={() => setLiveAuditOpen((v) => !v)}
        telemetryCount={telemetryCount}
        unreadAlertCount={unreadCount}
        notifications={notifications}
        onPreviewNextReminder={handlePreviewNextReminder}
        onOpenNotifications={() => setNotificationsOpen(true)}
        onOpenPhoneOnboarding={() => setPhoneModalOpen(true)}
        onOpenIntegrations={() => setIntegrationsOpen(true)}
        onOpenPricing={() => setPricingOpen(true)}
      />

      <main className="mx-auto w-full max-w-[1380px] flex-1 px-4 pt-6 sm:px-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <ContinuousTabs
            activeId={activeTab}
            onChange={(id) => setActiveTab(id as ActiveTab)}
            tabs={[
              { id: "SCAN", label: "Check Prescription" },
              {
                id: "ROUTINE",
                label: `Daily Medicines (${activeMedCount})`,
              },
              {
                id: "TRENDS",
                label:
                  driftCount > 0
                    ? `Lab History • ${driftCount} Alert`
                    : "Lab History",
              },
            ]}
          />
        </div>

        <section
          aria-label="Profile Clinical KPIs"
          className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4"
        >
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            className="clinical-card-hover p-4"
          >
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Today&apos;s Doses</span>
              <Pill className="h-4 w-4 text-teal-700" />
            </div>
            <div className="mt-2 flex items-baseline gap-2 font-mono tabular-nums">
              <span className="text-2xl font-extrabold text-slate-900">
                <AnimatedNumber value={activeMedCount} />
              </span>
              <span className="font-sans text-xs font-semibold text-teal-700">
                <AnimatedNumber value={takenMedIds.size} /> of{" "}
                <AnimatedNumber value={uniqueMedIds.size} /> taken (
                <AnimatedNumber value={adherencePct} suffix="%" />)
              </span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-teal-600 transition-all duration-300"
                style={{ width: `${adherencePct}%` }}
              />
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.04 }}
            className="clinical-card-hover p-4"
          >
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Duplicate Salts</span>
              {duplicateAlerts.length > 0 ? (
                <ShieldAlert className="h-4 w-4 text-rose-600" />
              ) : (
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
              )}
            </div>
            <div className="mt-2.5">
              {duplicateAlerts.length > 0 ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-700">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-rose-600" />
                  {duplicateAlerts.length} overlapping salts found
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700">
                  No duplicate salts
                </span>
              )}
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.08 }}
            className="clinical-card-hover p-4"
          >
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Generic Savings</span>
              <IndianRupee className="h-4 w-4 text-emerald-600" />
            </div>
            <div className="mt-2 flex items-baseline gap-1.5 font-mono tabular-nums">
              <span className="text-2xl font-extrabold text-emerald-700">
                ₹<AnimatedNumber value={totalMonthlySavings} />
              </span>
              <span className="font-sans text-xs font-medium text-slate-500">
                / month via Jan Aushadhi
              </span>
            </div>
          </motion.div>

          <motion.button
            type="button"
            onClick={() => setActiveTab("TRENDS")}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.12 }}
            className="clinical-card-hover p-4 text-left"
          >
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Lab Alerts</span>
              <Activity className="h-4 w-4 text-amber-600" />
            </div>
            <div className="mt-2.5">
              {driftCount > 0 ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-800 tabular-nums">
                  {driftCount} {driftCount === 1 ? "value" : "values"} near limit
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700">
                  All {trends.length} labs normal
                </span>
              )}
            </div>
          </motion.button>
        </section>

        {apiError && (
          <div
            role="alert"
            className="mb-5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-950"
          >
            {apiError}
          </div>
        )}

        {snoozeToast && (
          <div
            role="status"
            className="mb-5 rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs font-bold text-teal-900"
          >
            {snoozeToast}
          </div>
        )}

        {activeTab === "SCAN" && (
          <LiveDoseBanner
            schedule={schedule}
            adherencePct={adherencePct}
            takenCount={takenMedIds.size}
            totalCount={uniqueMedIds.size}
            onTakeDose={handleToggleTaken}
            onPreviewReminder={setReminderTarget}
            onOpenRoutineTab={() => setActiveTab("ROUTINE")}
          />
        )}

        {activeTab === "SCAN" && (
          <ScanSafetyView
            docType={docType}
            onChangeDocType={setDocType}
            onUploadFile={handleUploadFile}
            isIngesting={isIngesting}
            stageEvent={stageEvent}
            sandboxCases={sandboxCases}
            activeSandboxId={activeSandboxId}
            onRunSandboxCase={handleRunSandboxCase}
            previewImageUrl={previewImageUrl}
            ocrBBoxes={ocrBBoxes}
            telemetry={telemetry}
            extractionEngine={extractionEngine}
            extractionNotice={extractionNotice}
            extractedMedicines={extractedMedicines}
            duplicateAlerts={duplicateAlerts}
            savingsAnalysis={savingsAnalysis}
            totalMonthlySavings={totalMonthlySavings}
            onSaveToRoutine={handleSaveToRoutine}
            savingRoutine={savingRoutine}
            routineSavedBanner={routineSavedBanner}
            onInspectLowConfidence={() =>
              setLowConfidenceQueue(
                extractedMedicines.filter((m) => m.confidence < 0.8)
              )
            }
            onOpenIntegrations={() => setIntegrationsOpen(true)}
            onOpenQuickAddMed={() => setQuickAddMedOpen(true)}
          />
        )}

        {activeTab === "ROUTINE" && (
          <PillRoutineView
            schedule={schedule}
            language={language}
            loading={scheduleLoading}
            onToggleTaken={handleToggleTaken}
            onDeleteMed={handleDeleteMed}
            onPreviewReminder={setReminderTarget}
          />
        )}

        {activeTab === "TRENDS" && (
          <LabTrendsView
            profileId={selectedProfileId}
            profileName={activeProfile?.full_name || "Family Member"}
            series={trends}
            loading={trendsLoading}
            onAddObservation={handleAddObservation}
          />
        )}
      </main>

      <SafetyDisclaimer />

      <LiveAuditDrawer
        open={liveAuditOpen}
        onClose={() => setLiveAuditOpen(false)}
        previewImageUrl={previewImageUrl}
        ocrBBoxes={ocrBBoxes}
        rapidfuzzMatches={rapidfuzzMatches}
        extractedMedicines={extractedMedicines}
        extractedBiomarkers={extractedBiomarkers}
        savingsAnalysis={savingsAnalysis}
        telemetry={telemetry}
        piiRedactedCount={piiRedactedCount}
      />

      <NotificationCenterDrawer
        open={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
        notifications={notifications}
        unreadCount={unreadCount}
        activeProfileId={selectedProfileId}
        onRefreshNotifications={refreshNotifications}
        onNavigateTab={setActiveTab}
      />

      {lowConfidenceQueue.length > 0 && (
        <ConfidenceModal
          items={lowConfidenceQueue}
          onConfirm={handleConfirmLowConfidence}
          onCancel={() => setLowConfidenceQueue([])}
        />
      )}

      {pricingOpen && <PricingModal onClose={() => setPricingOpen(false)} />}

      {addProfileOpen && (
        <AddProfileModal
          onClose={() => setAddProfileOpen(false)}
          onCreate={handleCreateProfile}
        />
      )}

      {quickAddMedOpen && selectedProfileId && (
        <QuickAddMedicineModal
          profileId={selectedProfileId}
          profileName={activeProfile?.full_name || "Family Member"}
          onClose={() => setQuickAddMedOpen(false)}
          onAdded={handleQuickMedAdded}
        />
      )}

      {(user.needs_phone_onboarding || phoneModalOpen) && (
        <PhoneOnboardingModal
          canDismiss={!user.needs_phone_onboarding}
          onClose={() => setPhoneModalOpen(false)}
          onCompleted={() => {
            setPhoneModalOpen(false);
            refreshNotifications();
          }}
        />
      )}

      {integrationsOpen && (
        <IntegrationsModal
          onClose={() => setIntegrationsOpen(false)}
          hasPendingScanFile={Boolean(lastUploadedFile)}
          onRerunScan={() => {
            if (lastUploadedFile) {
              handleUploadFile(lastUploadedFile);
            }
          }}
        />
      )}

      <PillReminderModal
        target={reminderTarget}
        profileName={activeProfile?.full_name || "Patient"}
        language={language}
        onClose={() => setReminderTarget(null)}
        onMarkTaken={handleToggleTaken}
        onSnooze={handleSnoozeReminder}
      />
    </div>
  );
}
