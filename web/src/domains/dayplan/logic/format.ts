/** "YYYY-MM-DD" as the locale writes a day, for example "Oct 12". It is a calendar date, so no zone shifts it. */
export function formatDay(day: string, locale: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return day;
  const at = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", timeZone: "UTC" }).format(at);
}

/**
 * An instant (RFC 3339) as a clock time in the locale, for example "2:30 PM". The device's own zone unless
 * one is given. Text that is not a time comes back as it was.
 */
export function formatTime(iso: string, locale: string, timeZone?: string): string {
  const at = Date.parse(iso);
  if (Number.isNaN(at)) return iso;
  return new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", timeZone }).format(at);
}

/** Where a Task's last day falls against the plan's day. Both are "YYYY-MM-DD", so they compare as text. */
export function dueWhen(windowEnd: string, today: string): "past" | "today" | "later" {
  if (windowEnd === today) return "today";
  return windowEnd < today ? "past" : "later";
}

/** How many days a Task's last day lies before the plan's day (0 when it is today or later). Both are "YYYY-MM-DD", so no zone shifts them. */
export function daysLate(windowEnd: string, today: string): number {
  const at = (day: string) => Date.parse(`${day}T00:00:00Z`);
  const days = Math.round((at(today) - at(windowEnd)) / 86_400_000);
  return Number.isNaN(days) ? 0 : Math.max(0, days);
}

/** "YYYY-MM-DD" as the title line of a day, for example "Terça, 25 de novembro" (pt-BR drops "-feira", as the artboards write it). It is a calendar date, so no zone shifts it. */
export function formatDayTitle(day: string, locale: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return day;
  const at = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const text = new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(at);
  return text.charAt(0).toLocaleUpperCase(locale) + text.slice(1).replace("-feira,", ",");
}

/** When the plan on screen was read (`dataUpdatedAt`, epoch milliseconds) as a clock time in the Home's zone. */
export function readAtTime(updatedAt: number, locale: string, timeZone?: string): string {
  return formatTime(new Date(updatedAt).toISOString(), locale, timeZone);
}
