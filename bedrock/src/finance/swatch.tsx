import { cn } from "../lib/cn";
import type { SpendingCategoryId } from "./category-tag";

export type SwatchColor = "positive" | "danger" | "brand" | "warning" | SpendingCategoryId;

// Also ShareBar's fills. Every colour is a whole literal: Tailwind finds classes as complete strings, so never build them from the id.
export const swatchColors: Record<SwatchColor, string> = {
  positive: "bg-positive", danger: "bg-danger", brand: "bg-brand", warning: "bg-warning",
  housing: "bg-cat-housing", "household-bills": "bg-cat-household-bills", groceries: "bg-cat-groceries", "eating-out": "bg-cat-eating-out",
  transport: "bg-cat-transport", health: "bg-cat-health", education: "bg-cat-education", leisure: "bg-cat-leisure",
  shopping: "bg-cat-shopping", subscriptions: "bg-cat-subscriptions", pets: "bg-cat-pets", "taxes-fees": "bg-cat-taxes-fees", other: "bg-cat-other",
};

/** An 8px colour dot beside a label. Decorative: the label is text, and colour is never the only cue. */
export function Swatch({ color, className }: { color: SwatchColor; className?: string }) {
  return <span aria-hidden className={cn("inline-block size-2 shrink-0 rounded-full", swatchColors[color], className)} />;
}
