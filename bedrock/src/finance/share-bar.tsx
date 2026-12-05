import type { SpendingCategoryId } from "./category-tag";
import { swatchColors } from "./swatch";

export interface ShareBarSegment {
  category: SpendingCategoryId;
  /** A fraction of the whole; the shares sum to at most 1. */
  share: number;
}

/** How a Spending Category splits the whole: one segment per category. `label` is the spoken sentence, written by the screen ("Moradia 68%, Mercado 12%"). */
export function ShareBar({ segments, label }: { segments: ShareBarSegment[]; label: string }) {
  return (
    <div role="img" aria-label={label} className="flex h-3 gap-1">
      {segments.map((s) => (
        // A share under 1% keeps 2px so it stays visible; the width is dynamic, so it has no utility class.
        <div key={s.category} data-slot="segment" className={`min-w-0.5 rounded-sm ${swatchColors[s.category]}`} style={{ width: `${s.share * 100}%` }} />
      ))}
    </div>
  );
}
