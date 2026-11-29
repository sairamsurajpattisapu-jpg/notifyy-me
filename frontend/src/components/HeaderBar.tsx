import { useEffect, useRef, useState } from "react";
import {
  Bell,
  Check,
  ChevronDown,
  Cpu,
  LogOut,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  UserPlus,
} from "lucide-react";
import { ShimmerButton } from "@/components/shimmer-button";
import type { AuthUser, FamilyProfile, SupportedLanguage } from "../types/dawalens";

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
  liveAuditOpen: boolean;
  onToggleLiveAudit: () => void;
  telemetryCount: number;
  unreadAlertCount: number;
  onOpenNotifications: () => void;
  onOpenPhoneOnboarding: () => void;
  onOpenIntegrations: () => void;
  onOpenPricing: () => void;
}

const AVATAR_TONES = [
  "bg-teal-600 text-white",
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
  liveAuditOpen,
  onToggleLiveAudit,
  telemetryCount,
  unreadAlertCount,
  onOpenNotifications,
  onOpenPhoneOnboarding,
  onOpenIntegrations,
  onOpenPricing,
}: HeaderBarProps) {
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);

  const activeProfile =
    profiles.find((p) => p.id === selectedProfileId) || profiles[0] || null;

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (
        popoverRef.current &&
        !popoverRef.current.contains(e.target as Node)
      ) {
        setPopoverOpen(false);
      }
      if (
        accountRef.current &&
        !accountRef.current.contains(e.target as Node)
      ) {
        setAccountOpen(false);
      }
    };
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  return (
    <div className="sticky top-3 z-30 mx-auto w-full max-w-[1380px] px-4 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white/85 px-4 py-2.5 shadow-[0_4px_20px_-4px_rgba(15,23,42,0.06)] backdrop-blur-xl sm:px-5 lg:flex-nowrap">
        {/* Left: Brand Mark */}
        <div className="flex shrink-0 items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-teal-700 to-emerald-600 text-white shadow-sm">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-lg font-extrabold tracking-tight text-slate-900">
                Notifyy Me
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-800">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-600" />
                Salt Engine Active
              </span>
            </div>
            <p className="text-[11px] font-medium text-slate-500">
              Clinical Prescription Safety &amp; Lab Drift
            </p>
          </div>
        </div>

        {/* Center: Family Profile Switcher & Search */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative" ref={popoverRef}>
            <button
              type="button"
              onClick={() => setPopoverOpen((v) => !v)}
              aria-expanded={popoverOpen}
              className="flex min-h-[42px] items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/90 px-3 py-1 text-left transition-colors hover:border-teal-300 hover:bg-white"
            >
              {activeProfile ? (
                <>
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-teal-700 text-xs font-bold text-white">
                    {getInitials(activeProfile.full_name)}
                  </span>
                  <div className="leading-tight">
                    <div className="text-xs font-bold text-slate-900 sm:text-sm">
                      {activeProfile.full_name}
                    </div>
                    <div className="text-[11px] font-medium text-slate-500">
                      {activeProfile.relation}
                      {activeProfile.age ? `, ${activeProfile.age}y` : ""} •{" "}
                      <span className="font-semibold text-teal-700 tabular-nums">
                        {activeProfile.active_med_count} meds
                      </span>
                    </div>
                  </div>
                </>
              ) : (
                <span className="text-sm font-semibold text-slate-600">
                  Select Profile
                </span>
              )}
              <ChevronDown className="ml-1 h-4 w-4 text-slate-400" />
            </button>

            {popoverOpen && (
              <div className="clinical-card absolute left-0 z-50 mt-2 w-72 p-2">
                <div className="px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Family Profiles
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
                            <span className="tabular-nums">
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
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    <span>Add Family Member</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenQuickAddMed}
            className="flex min-h-[42px] items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-700 transition-colors hover:border-teal-300 hover:bg-teal-50/70 hover:text-teal-900"
          >
            <Search className="h-3.5 w-3.5 text-teal-700" />
            <span>Search Medicine</span>
            <kbd className="hidden rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-500 sm:inline">
              Ctrl+K
            </kbd>
          </button>
        </div>

        {/* Right: Language, Live Audit, Shimmer Pro CTA */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Language selector"
            className="flex overflow-hidden rounded-xl border border-slate-200 bg-slate-100 p-0.5"
          >
            {(
              [
                { code: "en", label: "EN" },
                { code: "hi", label: "हिन्दी" },
                { code: "te", label: "తెలుగు" },
              ] as const
            ).map((item) => (
              <button
                key={item.code}
                type="button"
                onClick={() => onChangeLanguage(item.code)}
                className={`min-h-[36px] rounded-lg px-2.5 text-xs font-bold transition-all ${
                  language === item.code
                    ? "bg-white text-teal-800 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onToggleLiveAudit}
            aria-pressed={liveAuditOpen}
            className={`flex min-h-[42px] items-center gap-2 rounded-xl border px-3 text-xs font-bold transition-all ${
              liveAuditOpen
                ? "border-slate-900 bg-slate-900 text-white shadow-sm"
                : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
            }`}
          >
            <Cpu
              className={`h-4 w-4 ${
                liveAuditOpen ? "text-emerald-400" : "text-teal-700"
              }`}
            />
            <span>Live Audit</span>
            {telemetryCount > 0 && (
              <span className="rounded-full bg-teal-600 px-1.5 py-0.5 text-[10px] font-extrabold text-white tabular-nums">
                {telemetryCount}
              </span>
            )}
          </button>

          {/* Notification Bell */}
          <button
            type="button"
            onClick={onOpenNotifications}
            aria-label="Open clinical alerts and SMS center"
            className="relative flex min-h-[42px] w-[42px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition-colors hover:border-teal-300 hover:bg-teal-50/60"
          >
            <Bell className="h-4 w-4" />
            {unreadAlertCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-extrabold text-white tabular-nums shadow-sm">
                {unreadAlertCount}
              </span>
            )}
          </button>

          <ShimmerButton
            type="button"
            onClick={onOpenPricing}
            className="min-h-[42px] bg-gradient-to-r from-amber-600 to-amber-500 px-3.5 py-2 text-xs text-white hover:from-amber-700 hover:to-amber-600"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Pro</span>
          </ShimmerButton>

          {/* User Account Menu */}
          <div className="relative" ref={accountRef}>
            <button
              type="button"
              onClick={() => setAccountOpen((v) => !v)}
              className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-bold text-slate-800 hover:bg-white"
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
              {user.needs_phone_onboarding && (
                <span className="h-2 w-2 rounded-full bg-amber-500" title="Link +91 mobile" />
              )}
              <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
            </button>

            {accountOpen && (
              <div className="clinical-card absolute right-0 z-50 mt-2 w-64 p-2">
                <div className="border-b border-slate-100 px-2.5 py-2">
                  <div className="text-xs font-extrabold text-slate-900">
                    {user.full_name}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {user.email || user.phone_e164}
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-extrabold text-teal-800">
                      {user.plan_tier}
                    </span>
                    {user.phone_e164 ? (
                      <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-800">
                        {user.phone_e164.slice(0, 5)}XXXX{user.phone_e164.slice(-4)}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setAccountOpen(false);
                          onOpenPhoneOnboarding();
                        }}
                        className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-900"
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
                    onOpenNotifications();
                  }}
                  className="mt-1 flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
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
                  className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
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
                  className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>
    </div>
  );
}
