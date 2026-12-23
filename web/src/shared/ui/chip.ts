/** The pill that filters or toggles (the design's `hm-chip`): 44px tall, brand when pressed. Whole class string, so Tailwind finds it. */
// The focus ring is inset: a chip sits in a sideways strip, which cuts what it draws outside itself.
export const CHIP =
  "inline-flex min-h-11 flex-none cursor-pointer items-center gap-2 whitespace-nowrap rounded-full border border-border-strong bg-surface px-4 text-sm font-medium text-text aria-pressed:border-brand aria-pressed:bg-brand-soft focus-visible:-outline-offset-2";
