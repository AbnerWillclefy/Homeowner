import type { ItemDetail, ItemPrice, UnitKind } from "../api";

export interface PricePoint {
  day: string;
  cents: number;
  store: string;
}

/** The chart's points, oldest first: the API sends the newest purchase first, same-day ones in the order the backend picks the last price from. */
export const chartPoints = (prices: ItemPrice[]): PricePoint[] =>
  prices.map((p) => ({ day: p.issuedOn, cents: p.unitPriceCents, store: p.storeName })).reverse();

/** The cheapest purchase; on a tie the latest, which is what is true today. */
export const lowestPoint = (points: PricePoint[]): PricePoint | undefined =>
  points.reduce<PricePoint | undefined>((best, p) => (!best || p.cents <= best.cents ? p : best), undefined);

/**
 * `empty`: never bought. `ready`: at least one purchase; `avgDays` is the days `amountMilli` of the item (counted in `unitKind`) lasts, all
 * three null until a cycle is complete, and the sheet explains that instead of showing a zero.
 */
export type DetailView =
  | { kind: "empty" }
  | { kind: "ready"; points: PricePoint[]; last: PricePoint; lowest: PricePoint; avgDays: number | null; amountMilli: number | null; unitKind: UnitKind | null };

export function detailView(detail: ItemDetail): DetailView {
  const points = chartPoints(detail.prices);
  const last = points.at(-1);
  const lowest = lowestPoint(points);
  if (!last || !lowest) return { kind: "empty" };
  const { unitKind, durationAmountMilli } = detail.item;
  const counted = detail.avgDurationDays !== null && durationAmountMilli !== undefined && unitKind !== null;
  return { kind: "ready", points, last, lowest, avgDays: counted ? detail.avgDurationDays : null, amountMilli: counted ? durationAmountMilli : null, unitKind: counted ? unitKind : null };
}

/** The catalog key for "N days" and its count: singular for exactly one. */
export const daysCopy = (days: number) => ({ key: days === 1 ? ("pantry.item.days.one" as const) : ("pantry.item.days.many" as const), count: days });

/** "1 kg dura", "500 g duram": the verb agrees with the number as shown (grams under 1000, else kg or units), by the locale's plural rule. */
export const lastsKey = (amountMilli: number, kind: UnitKind, locale: string) => {
  const shown = kind === "weight" && amountMilli < 1000 ? amountMilli : amountMilli / 1000;
  return new Intl.PluralRules(locale).select(shown) === "one" ? ("pantry.item.lasts.one" as const) : ("pantry.item.lasts.many" as const);
};

/** The day after `day` (`YYYY-MM-DD`), by UTC arithmetic so the device's zone cannot shift it. */
const nextDay = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** The days a run-out may fall on: after the latest purchase (`prices` is newest first) up to `today`, a São Paulo day. `min` is null for an item never bought. */
export const ranOutBounds = (prices: ItemPrice[], today: string): { min: string | null; max: string; any: boolean } => {
  const min = prices[0] ? nextDay(prices[0].issuedOn) : null;
  return { min, max: today, any: min === null || min <= today };
};

/** The field code `on` earns before the write, the same the API answers; null when it is allowed. */
export const ranOutDayError = (on: string, b: { min: string | null; max: string }): string | null =>
  !/^\d{4}-\d{2}-\d{2}$/.test(on) || Number.isNaN(Date.parse(on)) ? "invalid" : on > b.max ? "future" : b.min !== null && on < b.min ? "before_purchase" : null;
