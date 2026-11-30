import type { Translate } from "../../../shared/i18n";

// The schedule counts days (ADR 0001), so a calendar month cannot be stored: Monthly is 30 days.
const NAMED = { 7: "chores.interval.weekly", 14: "chores.interval.every_2_weeks", 30: "chores.interval.monthly" } as const;

/** The words for a Chore's repeat: one-off, a named interval (daily, weekly, every 2 weeks, monthly), or every N days. */
export function intervalText(t: Translate, intervalDays: number | null): string {
  if (intervalDays === null) return t("chores.item.once");
  if (intervalDays === 1) return t("chores.item.daily");
  const named = NAMED[intervalDays as keyof typeof NAMED];
  return named ? t(named) : t("chores.item.every", { days: intervalDays });
}
