/** The word between the two dates of a week: "17 a 23 de nov.", "Nov 17 to 23". */
const TO: Record<string, string> = { "pt-BR": "a", "en-US": "to" };

/**
 * A week as a range of calendar days (YYYY-MM-DD, no zone shifts them), as the TodayInsight artboard draws it:
 * short months for the title ("17 a 23 de nov."), long ones for the dismiss control's name. A week over two months
 * names both ("29 de nov. a 5 de dez."). A date it cannot read comes back as given.
 */
export function formatWeek(start: string, end: string, locale: string, month: "short" | "long"): string {
  const at = (day: string) => (/^\d{4}-\d{2}-\d{2}$/.test(day) ? Date.parse(`${day}T00:00:00Z`) : NaN);
  const [from, to] = [at(start), at(end)];
  if (Number.isNaN(from) || Number.isNaN(to)) return `${start} ${TO[locale] ?? "-"} ${end}`;
  const range = new Intl.DateTimeFormat(locale, { day: "numeric", month, timeZone: "UTC" }).formatRange(from, to);
  // The ICU range separator is a dash; the artboard spells it out.
  return range.replace(/\s*[–-]\s*/, ` ${TO[locale] ?? "-"} `);
}
