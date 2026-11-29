const DAY = /^(\d{4})-(\d{2})-\d{2}$/;

/**
 * The month a Resident joined, for "No lar desde {month}": "setembro" in the Home's current year, "setembro de
 * 2029" in an earlier one. `today` is the Home's date, never the device clock. A value that is not a date is
 * returned as it is.
 */
export function formatSince(joinedAt: string, today: string, locale: string): string {
  const joined = DAY.exec(joinedAt);
  const now = DAY.exec(today);
  if (!joined) return joinedAt;
  const at = Date.UTC(Number(joined[1]), Number(joined[2]) - 1, 1);
  const sameYear = now !== null && now[1] === joined[1];
  return new Intl.DateTimeFormat(locale, { month: "long", ...(sameYear ? {} : { year: "numeric" }), timeZone: "UTC" }).format(at);
}
