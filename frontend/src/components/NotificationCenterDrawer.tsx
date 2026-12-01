import { useEffect, useState } from "react";
import { motion } from "motion/react";
import {
  AlertOctagon,
  AlertTriangle,
  Bell,
  CheckCheck,
  Info,
  MessageSquare,
  Send,
  Settings,
  X,
} from "lucide-react";
import {
  fetchNotificationPreferences,
  fetchSmsOutbox,
  markAllNotificationsRead,
  markNotificationRead,
  sendTestSms,
  updateNotificationPreferences,
} from "../api/client";
import { formatLabel } from "../lib/utils";
import type {
  NotificationItem,
  NotificationPreferences,
  SMSDispatchLogItem,
  SupportedLanguage,
} from "../types/dawalens";

interface NotificationCenterDrawerProps {
  open: boolean;
  onClose: () => void;
  notifications: NotificationItem[];
  unreadCount: number;
  activeProfileId: string;
  onRefreshNotifications: () => Promise<void>;
  onNavigateTab: (tab: "SCAN" | "ROUTINE" | "TRENDS") => void;
}

type DrawerTab = "ALERTS" | "PREFS" | "OUTBOX";
type AlertFilter = "ALL" | "CRITICAL" | "REMINDERS";

export function NotificationCenterDrawer({
  open,
  onClose,
  notifications,
  unreadCount,
  activeProfileId,
  onRefreshNotifications,
  onNavigateTab,
}: NotificationCenterDrawerProps) {
  const [tab, setTab] = useState<DrawerTab>("ALERTS");
  const [filter, setFilter] = useState<AlertFilter>("ALL");
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [outbox, setOutbox] = useState<SMSDispatchLogItem[]>([]);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const loadAuxData = async () => {
    try {
      const [p, o] = await Promise.all([
        fetchNotificationPreferences(),
        fetchSmsOutbox(),
      ]);
      setPrefs(p);
      setOutbox(o);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (open) {
      loadAuxData();
    }
  }, [open]);

  if (!open) return null;

  const filteredAlerts = notifications.filter((n) => {
    if (filter === "CRITICAL") return n.severity === "CRITICAL" || n.severity === "WARNING";
    if (filter === "REMINDERS") return n.category === "PILL_REMINDER";
    return true;
  });

  const handleSavePrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prefs) return;
    setSavingPrefs(true);
    try {
      const updated = await updateNotificationPreferences({
        phone_e164: prefs.phone_e164,
        sms_enabled: prefs.sms_enabled,
        preferred_lang: prefs.preferred_lang,
        alert_duplicate_salt: prefs.alert_duplicate_salt,
        alert_lab_drift: prefs.alert_lab_drift,
        alert_pill_reminders: prefs.alert_pill_reminders,
        morning_time: prefs.morning_time,
        afternoon_time: prefs.afternoon_time,
        night_time: prefs.night_time,
      });
      setPrefs(updated);
      setToastMsg("SMS & reminder preferences saved.");
      window.setTimeout(() => setToastMsg(null), 3000);
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleSendTestSms = async (
    templateKey: "PILL_REMINDER" | "DUPLICATE_SALT_ALERT"
  ) => {
    await sendTestSms(activeProfileId || undefined, templateKey);
    await Promise.all([onRefreshNotifications(), loadAuxData()]);
    setToastMsg("Clinical SMS & in-app alert dispatched.");
    window.setTimeout(() => setToastMsg(null), 3000);
    setTab("OUTBOX");
  };

  const tabMap: Record<string, "SCAN" | "ROUTINE" | "TRENDS"> = {
    scan: "SCAN",
    routine: "ROUTINE",
    trends: "TRENDS",
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/35 backdrop-blur-sm">
      <div className="flex-1" onClick={onClose} aria-hidden="true" />
      <motion.aside
        initial={{ x: "100%" }}
        animate={{ x: 0 }}
        transition={{ type: "spring", stiffness: 360, damping: 34 }}
        aria-label="Clinical Alerts & SMS Center"
        className="flex h-full w-full max-w-xl flex-col border-l border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between bg-slate-900 px-5 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <Bell className="h-5 w-5 text-emerald-400" />
            <div>
              <h2 className="text-base font-extrabold">
                Alerts &amp; SMS Gateway Center
              </h2>
              <p className="text-[11px] text-slate-400">
                {unreadCount} unread alerts • Provider:{" "}
                {(prefs?.active_sms_provider || "mock") === "mock"
                  ? "BUILT-IN"
                  : prefs?.active_sms_provider.toUpperCase()}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Alerts Center"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-700 text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* 3 Drawer Tabs */}
        <div className="border-b border-slate-200 bg-slate-50 px-5 py-2.5">
          <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1">
            {(
              [
                { id: "ALERTS", label: `Alerts (${notifications.length})`, icon: Bell },
                { id: "PREFS", label: "SMS Settings", icon: Settings },
                { id: "OUTBOX", label: `SMS Outbox (${outbox.length})`, icon: MessageSquare },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg text-xs font-extrabold transition-all ${
                  tab === t.id
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <t.icon className="h-3.5 w-3.5" />
                <span>{t.label}</span>
              </button>
            ))}
          </div>
        </div>

        {toastMsg && (
          <div className="mx-5 mt-3 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-900">
            {toastMsg}
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-5">
          {tab === "ALERTS" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex gap-1.5">
                  {(["ALL", "CRITICAL", "REMINDERS"] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setFilter(f)}
                      className={`min-h-[32px] rounded-full px-3 text-xs font-bold ${
                        filter === f
                          ? "bg-slate-900 text-white"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      {f === "ALL" ? "All" : f === "CRITICAL" ? "Critical" : "Reminders"}
                    </button>
                  ))}
                </div>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={async () => {
                      await markAllNotificationsRead();
                      await onRefreshNotifications();
                    }}
                    className="flex min-h-[32px] items-center gap-1 text-xs font-bold text-teal-700 hover:underline"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    <span>Mark all read</span>
                  </button>
                )}
              </div>

              {filteredAlerts.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500">
                  No notifications in this category.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {filteredAlerts.map((n) => (
                    <div
                      key={n.id}
                      onClick={async () => {
                        if (!n.is_read) {
                          await markNotificationRead(n.id);
                          await onRefreshNotifications();
                        }
                        onNavigateTab(tabMap[n.action_tab] || "SCAN");
                        onClose();
                      }}
                      className={`cursor-pointer rounded-2xl border p-3.5 transition-all hover:border-teal-400 ${
                        n.is_read
                          ? "border-slate-200 bg-white"
                          : "border-teal-200 bg-teal-50/40"
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        {n.severity === "CRITICAL" ? (
                          <AlertOctagon className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
                        ) : n.severity === "WARNING" ? (
                          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                        ) : (
                          <Info className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" />
                        )}
                        <div className="flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-extrabold text-slate-900">
                              {n.title}
                            </span>
                            {!n.is_read && (
                              <span className="h-2 w-2 rounded-full bg-rose-600" />
                            )}
                          </div>
                          <p className="mt-1 text-xs text-slate-600">{n.message}</p>
                          <div className="mt-2 flex items-center gap-2 text-[10px] font-bold uppercase text-slate-400">
                            <span>{n.category.replace(/_/g, " ")}</span>
                            {n.sms_dispatched && (
                              <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-emerald-800">
                                SMS Dispatched
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === "PREFS" && prefs && (
            <form onSubmit={handleSavePrefs} className="space-y-4">
              <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-3 text-xs font-bold text-teal-900">
                Active SMS Gateway: {prefs.active_sms_provider.toUpperCase()}{" "}
                (Pre-wired for Fast2SMS, MSG91 &amp; Twilio via .env)
              </div>

              <label className="block">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Caregiver +91 Mobile Number
                </span>
                <input
                  type="tel"
                  value={prefs.phone_e164 || ""}
                  onChange={(e) =>
                    setPrefs({ ...prefs, phone_e164: e.target.value })
                  }
                  placeholder="+919876543210"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold tabular-nums"
                />
              </label>

              <label className="block">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  SMS Alert Language
                </span>
                <select
                  value={prefs.preferred_lang}
                  onChange={(e) =>
                    setPrefs({
                      ...prefs,
                      preferred_lang: e.target.value as SupportedLanguage,
                    })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold"
                >
                  <option value="en">English</option>
                  <option value="hi">हिन्दी (Hindi)</option>
                  <option value="te">తెలుగు (Telugu)</option>
                </select>
              </label>

              <div className="space-y-2 rounded-xl border border-slate-200 p-3.5 text-sm font-semibold">
                <label className="flex items-center justify-between">
                  <span>Enable SMS Alerts</span>
                  <input
                    type="checkbox"
                    checked={prefs.sms_enabled}
                    onChange={(e) =>
                      setPrefs({ ...prefs, sms_enabled: e.target.checked })
                    }
                    className="h-4 w-4 accent-teal-700"
                  />
                </label>
                <label className="flex items-center justify-between">
                  <span>Duplicate Salt Alerts</span>
                  <input
                    type="checkbox"
                    checked={prefs.alert_duplicate_salt}
                    onChange={(e) =>
                      setPrefs({
                        ...prefs,
                        alert_duplicate_salt: e.target.checked,
                      })
                    }
                    className="h-4 w-4 accent-teal-700"
                  />
                </label>
                <label className="flex items-center justify-between">
                  <span>Lab Drift Alerts</span>
                  <input
                    type="checkbox"
                    checked={prefs.alert_lab_drift}
                    onChange={(e) =>
                      setPrefs({ ...prefs, alert_lab_drift: e.target.checked })
                    }
                    className="h-4 w-4 accent-teal-700"
                  />
                </label>
                <label className="flex items-center justify-between">
                  <span>Scheduled Pill Reminders</span>
                  <input
                    type="checkbox"
                    checked={prefs.alert_pill_reminders}
                    onChange={(e) =>
                      setPrefs({
                        ...prefs,
                        alert_pill_reminders: e.target.checked,
                      })
                    }
                    className="h-4 w-4 accent-teal-700"
                  />
                </label>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <label className="block text-xs font-bold text-slate-600">
                  Morning
                  <input
                    type="time"
                    value={prefs.morning_time}
                    onChange={(e) =>
                      setPrefs({ ...prefs, morning_time: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs font-bold"
                  />
                </label>
                <label className="block text-xs font-bold text-slate-600">
                  Afternoon
                  <input
                    type="time"
                    value={prefs.afternoon_time}
                    onChange={(e) =>
                      setPrefs({ ...prefs, afternoon_time: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs font-bold"
                  />
                </label>
                <label className="block text-xs font-bold text-slate-600">
                  Night
                  <input
                    type="time"
                    value={prefs.night_time}
                    onChange={(e) =>
                      setPrefs({ ...prefs, night_time: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs font-bold"
                  />
                </label>
              </div>

              <button
                type="submit"
                disabled={savingPrefs}
                className="min-h-[44px] w-full rounded-xl bg-slate-900 text-sm font-bold text-white hover:bg-slate-800"
              >
                {savingPrefs ? "Saving..." : "Save Preferences"}
              </button>

              <div className="border-t border-slate-200 pt-4">
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                  Instant Clinical Alert Dispatch
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleSendTestSms("PILL_REMINDER")}
                    className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-teal-300 bg-teal-50 px-3 text-xs font-bold text-teal-900 hover:bg-teal-100"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>Send Pill Alert SMS</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSendTestSms("DUPLICATE_SALT_ALERT")}
                    className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3 text-xs font-bold text-rose-900 hover:bg-rose-100"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>Send Salt Alert SMS</span>
                  </button>
                </div>
              </div>
            </form>
          )}

          {tab === "OUTBOX" && (
            <div className="space-y-3">
              <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-bold text-slate-700">
                <span>
                  SMS Provider:{" "}
                  <strong className="text-teal-700">
                    {(prefs?.active_sms_provider || "mock") === "mock"
                      ? "Built-in"
                      : formatLabel(prefs?.active_sms_provider)}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => handleSendTestSms("PILL_REMINDER")}
                  className="rounded-lg bg-teal-700 px-2.5 py-1 text-[11px] text-white hover:bg-teal-800"
                >
                  + Send Alert SMS
                </button>
              </div>

              {outbox.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500">
                  No SMS messages dispatched yet.
                </p>
              ) : (
                outbox.map((sms) => (
                  <div
                    key={sms.id}
                    className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-bold text-slate-900">
                        {sms.recipient_masked}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-700">
                          {sms.provider} • {sms.language}
                        </span>
                        <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                          {formatLabel(sms.status)}
                        </span>
                      </div>
                    </div>
                    <p className="mt-2 rounded-lg border border-slate-200 bg-white p-2.5 text-xs font-medium text-slate-800">
                      {sms.message_body}
                    </p>
                    <div className="mt-1.5 text-[10px] font-semibold text-slate-400">
                      {formatLabel(sms.template_key)} • ID: {sms.provider_message_id}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </motion.aside>
    </div>
  );
}
