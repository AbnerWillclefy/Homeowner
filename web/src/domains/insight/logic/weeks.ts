import type { Translate } from "../../../shared/i18n/context";

const parts = (day: string, locale: string): { day: string; month: string } | null => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return null;
  const at = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const zone = { timeZone: "UTC" } as const;
  return {
    day: new Intl.DateTimeFormat(locale, { day: "numeric", ...zone }).format(at),
    month: new Intl.DateTimeFormat(locale, { month: "short", ...zone }).format(at),
  };
};

/** A week as its title, for example "17 a 23 de nov." or "Oct 28 to Nov 3". Both days are calendar dates, so no zone shifts them. */
export function weekRange(t: Translate, locale: string, weekStart: string, weekEnd: string): string {
  const start = parts(weekStart, locale);
  const end = parts(weekEnd, locale);
  if (!start || !end) return `${weekStart} – ${weekEnd}`;
  if (start.month === end.month) return t("insight.range.sameMonth", { start: start.day, end: end.day, month: start.month });
  return t("insight.range.crossMonth", { start: start.day, startMonth: start.month, end: end.day, endMonth: end.month });
}

/** A row's caption: the summary's first line. The row truncates it. */
export const firstLine = (text: string): string => (text.split("\n")[0] ?? "").trim();
