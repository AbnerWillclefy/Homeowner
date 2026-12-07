import type { ShoppingList, ShoppingListItem } from "../api";
import { amountLabel, kindOf } from "./amount";

/** How long a burst of taps on a stepper waits before one write carries its final value. */
export const WRITE_DELAY_MS = 500;

/** How much the expected total is over what is left of the groceries limit; null when it is not, or with no limit. A negative left counts. */
export const overBy = (totalCents: number, leftCents: number | undefined): number | null =>
  leftCents !== undefined && totalCents > leftCents ? totalCents - leftCents : null;

/** The Stepper's step and minimum in thousandths: a count steps by 1, a weight by 100 g. */
export const stepFor = (unit: string): { step: number; min: number } => (unit === "KG" ? { step: 100, min: 100 } : { step: 1000, min: 1000 });

/** "450 g", "1,5 kg" or "2 un": thousandths of the row's unit (`KG` is weight, the only other unit is `UN`), through the same helper as the item's history. `countUnit` is the unit's name in the User's language. */
export const quantityLabel = (quantityMilli: number, unit: string, locale: string, countUnit?: string): string =>
  amountLabel(quantityMilli, kindOf(unit), locale, countUnit);

/** The catalog key of a count's unit name: singular for exactly one. */
export const countUnitKey = (quantityMilli: number) => (quantityMilli === 1000 ? ("pantry.unit.count.one" as const) : ("pantry.unit.count.many" as const));

/** Ticks of items that left the list are dropped. */
export const pruneChecked = (ids: string[], items: ShoppingListItem[]): string[] => ids.filter((id) => items.some((i) => i.itemId === id));

export const unpricedCount = (items: ShoppingListItem[]): number => items.filter((i) => i.priceCents === undefined).length;

/** The list as it will be once a quantity is saved: the line repriced and the total moved by the difference. */
export function withQuantity(list: ShoppingList, itemId: string, quantityMilli: number): ShoppingList {
  let delta = 0;
  const items = list.items.map((i) => {
    if (i.itemId !== itemId) return i;
    if (i.unitPriceCents === undefined) return { ...i, quantityMilli };
    const priceCents = Math.round((i.unitPriceCents * quantityMilli) / 1000);
    delta = priceCents - (i.priceCents ?? 0);
    return { ...i, quantityMilli, priceCents };
  });
  return { ...list, items, expectedTotalCents: list.expectedTotalCents + delta };
}

/** The list as it will be once an item is removed. */
export function withoutItem(list: ShoppingList, itemId: string): ShoppingList {
  const gone = list.items.find((i) => i.itemId === itemId);
  return gone ? { ...list, items: list.items.filter((i) => i !== gone), expectedTotalCents: list.expectedTotalCents - (gone.priceCents ?? 0) } : list;
}
