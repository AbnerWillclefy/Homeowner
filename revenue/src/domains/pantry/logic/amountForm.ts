import type { UnitKind } from "../api";

/** The API's ceiling for one amount, in thousandths of a unit (grams for weight). */
export const MAX_AMOUNT_MILLI = 1_000_000_000;

/** The correction field's starting text: whole grams for weight, whole units for count, empty when the purchase has no amount. */
export function amountInput(amountMilli: number | null, kind: UnitKind | null): string {
  if (amountMilli === null || kind === null) return "";
  const whole = kind === "weight" ? amountMilli : Math.round(amountMilli / 1000);
  return whole < 1 ? "" : String(whole);
}

/** What the field's text sends, or the field code it earns before the write: `invalid` (not a whole number from 1) or `too_big` (over the API's ceiling). */
export function amountToMilli(text: string, kind: UnitKind): { milli: number } | { code: "invalid" | "too_big" } {
  const digits = text.trim();
  if (!/^\d+$/.test(digits)) return { code: "invalid" };
  const whole = Number(digits);
  if (whole < 1) return { code: "invalid" };
  const milli = kind === "weight" ? whole : whole * 1000;
  return milli > MAX_AMOUNT_MILLI ? { code: "too_big" } : { milli };
}
