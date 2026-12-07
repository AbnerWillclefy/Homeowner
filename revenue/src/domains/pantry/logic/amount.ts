import type { UnitKind } from "../api";

/** The kind a receipt unit reads as: weight for `KG` in any case, else count. */
// shortcut: mirrors pantry.KindOf, keep both in step until the API tells the client
export const kindOf = (unit: string): UnitKind => (unit.trim().toUpperCase() === "KG" ? "weight" : "count");

const number = (value: number, locale: string, digits: number) => new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(value);

/**
 * An item's amount for display: weight is grams (`milli` is whole grams: "500 g", from 1000 on "1,5 kg"), count is thousandths of a
 * unit ("2 un", "2,5 un"). `countUnit` is the unit's name in the User's language.
 */
export function amountLabel(milli: number, kind: UnitKind, locale: string, countUnit = "un"): string {
  if (kind === "count") return `${number(milli / 1000, locale, 3)} ${countUnit}`;
  return milli < 1000 ? `${number(milli, locale, 0)} g` : `${number(milli / 1000, locale, 3)} kg`;
}
