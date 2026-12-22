/** "YYYY-MM-DD" as day and month in the locale ("02/12" in pt-BR, "12/02" in English). A calendar date, so no zone shifts it. */
export function shortDate(day: string, locale: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Intl.DateTimeFormat(locale, { day: "2-digit", month: "2-digit", timeZone: "UTC" }).format(Date.UTC(y!, m! - 1, d));
}
