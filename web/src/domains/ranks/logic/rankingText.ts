/** A count the way the locale writes it: 3.120 in pt-BR, 3,120 in English. */
export const formatCount = (locale: string, n: number): string => new Intl.NumberFormat(locale).format(n);

/** The position as a place: "312º" in pt-BR, "312th" in English. */
export function positionText(locale: string, position: number): string {
  const n = formatCount(locale, position);
  if (!locale.startsWith("en")) return `${n}º`;
  const suffix = { one: "st", two: "nd", few: "rd", other: "th" }[new Intl.PluralRules(locale, { type: "ordinal" }).select(position) as "one" | "two" | "few" | "other"] ?? "th";
  return `${n}${suffix}`;
}

/** The time of the last read, "10:42", in the Resident's locale. */
export const timeText = (locale: string, at: number): string => new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" }).format(at);
