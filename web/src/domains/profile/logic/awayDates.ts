import type { MessageKey } from "../../../shared/i18n";

/** "YYYY-MM-DD" as day and month in the locale ("02/12" in pt-BR, "12/02" in English). A calendar date, so no zone shifts it. */
export function shortDate(day: string, locale: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Intl.DateTimeFormat(locale, { day: "2-digit", month: "2-digit", timeZone: "UTC" }).format(Date.UTC(y!, m! - 1, d));
}

/** A period that has started on the Home's `today` (both YYYY-MM-DD). One starting today is current. The only place this is decided. */
export const isAwayNow = (away: { startsOn: string }, today: string): boolean => away.startsOn <= today;

type T = (key: MessageKey, params?: Record<string, string | number>) => string;

/** Me's Ausência row, one line: no period, both dates of a scheduled one, or the end of the one running. */
export function awayCaption(away: { startsOn: string; endsOn: string } | null, today: string, t: T, locale: string): string {
  if (away === null) return t("away.row.none");
  if (isAwayNow(away, today)) return t("away.current", { end: shortDate(away.endsOn, locale) });
  return t("away.upcoming", { start: shortDate(away.startsOn, locale), end: shortDate(away.endsOn, locale) });
}
