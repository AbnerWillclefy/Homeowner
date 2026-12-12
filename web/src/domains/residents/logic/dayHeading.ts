export type DayHeading = { kind: "today" } | { kind: "yesterday" } | { kind: "weekday"; day: string };

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

/** A "YYYY-MM-DD" calendar date as UTC midnight, so the device zone can never shift it. NaN for anything else. */
function utcMidnight(day: string): number {
  const match = DAY.exec(day);
  if (!match) return Number.NaN;
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

/** How many calendar days `day` is before `today`, both "YYYY-MM-DD" (negative for a later day, NaN for an unreadable one). */
export function daysApart(day: string, today: string): number {
  return Math.round((utcMidnight(today) - utcMidnight(day)) / MS_PER_DAY);
}

/**
 * What a day's group is called, against the Home's own date. Both arguments are "YYYY-MM-DD": `today` is the
 * `date` the API answered (today in the Home's zone), never the device clock. Older days carry their date as well
 * as the weekday, and the Home's history reaches back any number of years.
 */
export function dayHeading(day: string, today: string): DayHeading {
  const apart = daysApart(day, today);
  if (apart === 0) return { kind: "today" };
  if (apart === 1) return { kind: "yesterday" };
  return { kind: "weekday", day };
}

/**
 * The heading's words. The weekday and date come from `Intl` in the locale, not from the catalogs. With `today`
 * (the Home's date), a day in another year also says its year.
 */
export function dayHeadingText(
  heading: DayHeading,
  locale: string,
  words: { today: string; yesterday: string },
  today?: string,
): string {
  if (heading.kind === "today") return words.today;
  if (heading.kind === "yesterday") return words.yesterday;
  const at = utcMidnight(heading.day);
  if (Number.isNaN(at)) return heading.day;
  const otherYear = today !== undefined && heading.day.slice(0, 4) !== today.slice(0, 4);
  return new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", ...(otherYear && { year: "numeric" }), timeZone: "UTC" }).format(at);
}
