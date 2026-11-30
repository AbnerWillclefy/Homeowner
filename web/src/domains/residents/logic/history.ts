import type { Translate } from "../../../shared/i18n";
import type { HistoryEntry, HistoryPage, HistoryResident } from "../api/api";

/** The entries of one Home-local day. */
export interface HistoryGroup {
  /** The Home-local date, YYYY-MM-DD. */
  day: string;
  entries: HistoryEntry[];
}

/**
 * The loaded pages as day groups, in the order days first appear (newest first). A day is matched by its key, not
 * by the entry before it: one day often spans two pages, and a time zone change can interleave days.
 */
export function groupHistory(pages: HistoryPage[]): HistoryGroup[] {
  const byDay = new Map<string, HistoryGroup>();
  for (const entry of pages.flatMap((page) => page.entries)) {
    const group = byDay.get(entry.completedOn);
    if (group) group.entries.push(entry);
    else byDay.set(entry.completedOn, { day: entry.completedOn, entries: [entry] });
  }
  return [...byDay.values()];
}

/** Who did it: the names in the locale's list form, or the unnamed text when everyone left. */
export function residentsLine(t: Translate, locale: string, residents: HistoryResident[]): string {
  if (residents.length === 0) return t("history.unnamed");
  return new Intl.ListFormat(locale, { style: "long", type: "conjunction" }).format(residents.map((resident) => resident.name));
}
