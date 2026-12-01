"use client";

import { type FC } from "react";
import { LayoutGroup, motion } from "motion/react";

interface TabItem {
  id: string;
  label: string;
}

interface ContinuousTabsProps {
  tabs?: TabItem[];
  defaultActiveId?: string;
  activeId?: string;
  onChange?: (id: string) => void;
}

const DEFAULT_TABS: TabItem[] = [
  { id: "SCAN", label: "Scan & Safety Audit" },
  { id: "ROUTINE", label: "Elder Pill Routine" },
  { id: "TRENDS", label: "Lab Trends" },
];

export const ContinuousTabs: FC<ContinuousTabsProps> = ({
  tabs = DEFAULT_TABS,
  defaultActiveId = "SCAN",
  activeId,
  onChange,
}) => {
  const active = activeId ?? defaultActiveId;

  return (
    <LayoutGroup>
      <nav
        aria-label="Primary clinical workspace navigation"
        className="relative inline-flex flex-wrap items-center gap-1 rounded-2xl border border-slate-900/[0.08] bg-white/85 p-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_2px_10px_-2px_rgba(15,23,42,0.06)] backdrop-blur-md"
      >
        {tabs.map((tab) => {
          const isActive = active === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChange?.(tab.id)}
              className="relative min-h-[42px] rounded-xl px-4 py-2 text-xs font-bold outline-none transition-colors sm:px-5 sm:text-sm"
            >
              {isActive && (
                <motion.div
                  layoutId="activeNavPill"
                  transition={{
                    type: "spring",
                    stiffness: 380,
                    damping: 32,
                  }}
                  className="absolute inset-0 rounded-xl bg-gradient-to-b from-teal-700 to-teal-800 shadow-[0_2px_8px_-1px_rgba(15,118,110,0.4),inset_0_1px_0_rgba(255,255,255,0.18)]"
                />
              )}
              <span
                className={`relative z-10 transition-colors duration-150 ${
                  isActive
                    ? "text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </span>
            </button>
          );
        })}
      </nav>
    </LayoutGroup>
  );
};
