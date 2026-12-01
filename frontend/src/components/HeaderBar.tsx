import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Award,
  Bell,
  BellRing,
  Check,
  ChevronDown,
  Cpu,
  ExternalLink,
  LogOut,
  Search,
  Settings,
  UserPlus,
} from "lucide-react";
import { formatLabel } from "../lib/utils";
import type {
  AuthUser,
  FamilyProfile,
  NotificationItem,
  SupportedLanguage,
} from "../types/dawalens";
import { BrandLogo } from "./BrandLogo";

interface HeaderBarProps {
  user: AuthUser;
  onLogout: () => void;
  profiles: FamilyProfile[];
  selectedProfileId: string;
  onSelectProfile: (id: string) => void;
  onOpenAddProfile: () => void;
  onOpenQuickAddMed: () => void;
  language: SupportedLanguage;
  onChangeLanguage: (lang: SupportedLanguage) => void;
  liveAuditOpen?: boolean;
  onToggleLiveAudit?: () => void;
  telemetryCount?: number;
  unreadAlertCount: number;
  notifications?: NotificationItem[];
  onPreviewNextReminder?: () => void;
  onOpenNotifications: () => void;
  onOpenPhoneOnboarding: () => void;
  onOpenIntegrations: () => void;
  onOpenPricing: () => void;
}

const AVATAR_TONES = [
  "bg-teal-700 text-white",
  "bg-indigo-600 text-white",
  "bg-amber-600 text-white",
  "bg-rose-600 text-white",
];

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");
}

export function HeaderBar({
  user,
  onLogout,
  profiles,
  selectedProfileId,
  onSelectProfile,
  onOpenAddProfile,
  onOpenQuickAddMed,
  language,
  onChangeLanguage,
  unreadAlertCount,
  notifications = [],
  onPreviewNextReminder,
  onOpenNotifications,
  onOpenPhoneOnboarding,
  onOpenIntegrations,
  onOpenPricing,
}: HeaderBarProps) {
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [bellPopoverOpen, setBellPopoverOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);
  const bellRef = useRef<HTMLDivElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);

  const activeProfile =
    profiles.find((p) => p.id === selectedProfileId) || profiles[0] || null;

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setPopoverOpen(false);
      }
      if (bellRef.current && !bellRef.current.contains(e.target as Node)) {
        setBellPopoverOpen(false);
      }
      if (accountRef.current && !accountRef.current.contains(e.target as Node)) {
        setAccountOpen(false);
      }
    };
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  return (
    <div className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur-xl">
      <header className="mx-auto flex h-16 w-full max-w-[1380px] items-center justify-between gap-3 px-4 sm:px-6 lg:gap-4">
        {/* Left: Brand Logo + Name */}
        <div className="flex shrink-0 items-center gap-3">
          <BrandLogo size={38} className="rounded-xl" />
          <div className="leading-tight">
            <span className="block text-base font-semibold tracking-tight text-slate-900 sm:text-lg">
              Notifyy Me
            </span>
            <p className="hidden text-[11px] font-medium text-slate-500 sm:block">
              Family Medicine &amp; Prescription Tracker
            </p>
          </div>
        </div>

        {/* Center: Compact Medicine Search */}
        <button
          type="button"
          onClick={onOpenQuickAddMed}
          className="hidden min-h-[40px] flex-1 max-w-xs items-center justify-between gap-2 rounded-xl border border-slate-200/90 bg-slate-50/80 px-3 text-xs font-medium text-slate-500 transition-colors hover:border-teal-300 hover:bg-white hover:text-slate-800 md:flex"
        >
          <span className="flex items-center gap-2">
            <Search className="h-3.5 w-3.5 text-teal-700" />
            <span>Search medicines</span>
          </span>
          <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-500">
            Ctrl+K
          </kbd>
        </button>

        {/* Right: Family Switcher, Language, Bell, Account */}
        <div className="flex items-center gap-2.5 sm:gap-3">
          {/* Mobile search icon */}
          <button
            type="button"
            onClick={onOpenQuickAddMed}
            aria-label="Search medicines"
            className="flex min-h-[40px] w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 md:hidden"
          >
            <Search className="h-4 w-4 text-teal-700" />
          </button>

          {/* 1. Family Member Switcher */}
          <div className="relative" ref={popoverRef}>
            <button
              type="button"
              onClick={() => setPopoverOpen((v) => !v)}
              aria-expanded={popoverOpen}
              className="flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-200/90 bg-slate-50/80 px-2.5 py-1 text-left transition-colors hover:border-teal-300 hover:bg-white"
            >
              {activeProfile ? (
                <>
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-teal-700 text-[11px] font-bold text-white">
                    {getInitials(activeProfile.full_name)}
                  </span>
                  <span className="hidden text-xs font-semibold text-slate-800 sm:inline">
                    {activeProfile.full_name}
                    {activeProfile.age ? ` • ${activeProfile.age}y` : ""}
                  </span>
                </>
              ) : (
                <span className="text-xs font-semibold text-slate-600">
                  Select Member
                </span>
              )}
              <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
            </button>

            <AnimatePresence>
              {popoverOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.98 }}
                  transition={{ duration: 0.16 }}
                  className="clinical-card absolute right-0 z-50 mt-2 w-72 p-2 sm:left-0 sm:right-auto"
                >
                  <div className="px-2.5 py-1.5 text-xs font-semibold text-slate-400">
                    Family Members
                  </div>
                  <div className="space-y-1">
                    {profiles.map((p, idx) => {
                      const isSelected = p.id === selectedProfileId;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            onSelectProfile(p.id);
                            setPopoverOpen(false);
                          }}
                          className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors ${
                            isSelected
                              ? "bg-teal-50 text-teal-950"
                              : "hover:bg-slate-50"
                          }`}
                        >
                          <span
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                              AVATAR_TONES[idx % AVATAR_TONES.length]
                            }`}
                          >
                            {getInitials(p.full_name)}
                          </span>
                          <div className="flex-1 leading-tight">
                            <div className="text-sm font-bold text-slate-900">
                              {p.full_name}
                            </div>
                            <div className="text-xs text-slate-500">
                              {p.relation}
                              {p.age ? ` • ${p.age}y` : ""} •{" "}
                              <span className="font-mono tabular-nums">
                                {p.active_med_count} active
                              </span>
                            </div>
                          </div>
                          {isSelected && (
                            <Check className="h-4 w-4 text-teal-700" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                  <div className="mt-2 border-t border-slate-100 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPopoverOpen(false);
                        onOpenAddProfile();
                      }}
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-slate-800"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      <span>Add Family Member</span>
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* 2. Language Switcher */}
          <div
            role="group"
            aria-label="Language selector"
            className="relative hidden overflow-hidden rounded-xl border border-slate-200/90 bg-slate-100/90 p-0.5 sm:flex"
          >
            {(
              [
                { code: "en", label: "EN" },
                { code: "hi", label: "हिन्दी" },
                { code: "te", label: "తెలుగు" },
              ] as const
            ).map((item) => {
              const isSelected = language === item.code;
              return (
                <button
                  key={item.code}
                  type="button"
                  onClick={() => onChangeLanguage(item.code)}
                  className="relative min-h-[34px] rounded-lg px-2.5 text-xs font-semibold transition-colors"
                >
                  {isSelected && (
                    <motion.span
                      layoutId="activeLangPill"
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-lg bg-white shadow-sm"
                    />
                  )}
                  <span
                    className={`relative z-10 ${
                      isSelected
                        ? "text-teal-800"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>

          {/* 3. Reminders Bell */}
          <div className="relative" ref={bellRef}>
            <button
              type="button"
              onClick={() => setBellPopoverOpen((v) => !v)}
              aria-label="Open reminders and alerts"
              aria-expanded={bellPopoverOpen}
              className="relative flex min-h-[40px] w-10 items-center justify-center rounded-xl border border-slate-200/90 bg-white text-slate-700 transition-colors hover:border-teal-300 hover:bg-teal-50/50"
            >
              <Bell className="h-4 w-4" />
              {unreadAlertCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-rose-600 px-1 font-mono text-[10px] font-bold text-white tabular-nums shadow-sm">
                  {unreadAlertCount}
                </span>
              )}
            </button>

            <AnimatePresence>
              {bellPopoverOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.98 }}
                  transition={{ duration: 0.16 }}
                  className="clinical-card absolute right-0 z-50 mt-2 w-80 p-3"
                >
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <span className="text-xs font-bold text-slate-600">
                      Reminders &amp; Alerts
                    </span>
                    <span className="rounded-full bg-teal-50 px-2 py-0.5 font-mono text-[10px] font-bold text-teal-800">
                      {unreadAlertCount} unread
                    </span>
                  </div>

                  {onPreviewNextReminder && (
                    <button
                      type="button"
                      onClick={() => {
                        setBellPopoverOpen(false);
                        onPreviewNextReminder();
                      }}
                      className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs font-bold text-amber-950 transition-colors hover:bg-amber-100"
                    >
                      <BellRing className="h-4 w-4 text-amber-700" />
                      <span>Trigger Voice Dose Alert</span>
                    </button>
                  )}

                  <div className="mt-2.5 max-h-48 space-y-1.5 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <p className="py-3 text-center text-xs text-slate-400">
                        No recent alerts.
                      </p>
                    ) : (
                      notifications.slice(0, 3).map((n) => (
                        <div
                          key={n.id}
                          className="rounded-xl border border-slate-100 bg-slate-50/70 p-2.5 text-xs"
                        >
                          <div className="font-bold text-slate-900">
                            {n.title}
                          </div>
                          <div className="mt-0.5 line-clamp-2 text-[11px] text-slate-600">
                            {n.message}
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setBellPopoverOpen(false);
                      onOpenNotifications();
                    }}
                    className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-slate-800"
                  >
                    <span>Open Alert &amp; SMS Center</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* 4. User Avatar & Plan Menu */}
          <div className="relative" ref={accountRef}>
            <button
              type="button"
              onClick={() => setAccountOpen((v) => !v)}
              className="flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-200/90 bg-slate-50/80 px-2.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-white"
            >
              {user.avatar_url ? (
                <img
                  src={user.avatar_url}
                  alt={user.full_name}
                  className="h-6 w-6 rounded-full object-cover"
                />
              ) : (
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 text-[10px] font-bold text-white">
                  {getInitials(user.full_name)}
                </span>
              )}
              <span className="hidden text-xs font-semibold text-teal-800 lg:inline">
                {formatLabel(user.plan_tier)}
              </span>
              {user.needs_phone_onboarding && (
                <span
                  className="h-2 w-2 rounded-full bg-amber-500"
                  title="Link +91 mobile"
                />
              )}
              <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
            </button>

            <AnimatePresence>
              {accountOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.98 }}
                  transition={{ duration: 0.16 }}
                  className="clinical-card absolute right-0 z-50 mt-2 w-64 p-2"
                >
                  <div className="border-b border-slate-100 px-2.5 py-2">
                    <div className="text-xs font-bold text-slate-900">
                      {user.full_name}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {user.email || user.phone_e164}
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <span className="rounded bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-800">
                        {formatLabel(user.plan_tier)}
                      </span>
                      {user.phone_e164 ? (
                        <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-800">
                          {user.phone_e164.slice(0, 5)}XXXX
                          {user.phone_e164.slice(-4)}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setAccountOpen(false);
                            onOpenPhoneOnboarding();
                          }}
                          className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900"
                        >
                          Link +91 Mobile
                        </button>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setAccountOpen(false);
                      onOpenPricing();
                    }}
                    className="mt-1 flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-50"
                  >
                    <Award className="h-3.5 w-3.5 text-amber-600" />
                    <span>Upgrade to Family Pro</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAccountOpen(false);
                      onOpenNotifications();
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Settings className="h-3.5 w-3.5 text-teal-700" />
                    <span>SMS &amp; Alert Settings</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAccountOpen(false);
                      onOpenIntegrations();
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Cpu className="h-3.5 w-3.5 text-teal-700" />
                    <span>API &amp; Vision Keys</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAccountOpen(false);
                      onLogout();
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Sign Out</span>
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </header>
    </div>
  );
}
