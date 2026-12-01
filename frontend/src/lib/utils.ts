import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const EXPLICIT_LABELS: Record<string, string> = {
  FAMILY_PRO: "Family Pro",
  PRO: "Family Pro",
  FREE_TIER: "Free Plan",
  FREE: "Free Plan",
  LAB_REPORT: "Lab Report",
  PRESCRIPTION: "Prescription",
  BEFORE_FOOD: "Before Food",
  AFTER_FOOD: "After Food",
  ANY: "Any Time",
  WATCHLIST_DRIFT: "Near Limit",
  OUT_OF_RANGE: "Out of Range",
  NORMAL: "Normal",
  EXACT_SALT_DUPLICATE: "Exact Salt Duplicate",
  PARTIAL_INGREDIENT_OVERLAP: "Partial Salt Overlap",
  DELIVERED_SANDBOX: "Delivered",
  FAILED_FALLBACK: "Fallback",
  SENT: "Sent",
  VIT_B12: "Vitamin B12",
  PILL_REMINDER: "Pill Reminder",
  DUPLICATE_SALT_ALERT: "Duplicate Salt Alert",
  LAB_DRIFT: "Lab Alert",
};

export function formatLabel(value?: string | null): string {
  if (!value) return "";
  const upper = value.trim().toUpperCase();
  if (EXPLICIT_LABELS[upper]) {
    return EXPLICIT_LABELS[upper];
  }
  return value
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}
