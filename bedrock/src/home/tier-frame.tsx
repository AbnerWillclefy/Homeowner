import type { ReactNode } from "react";
import { cn } from "../lib/cn";
import { TierEmblem, type Tier } from "./tier-emblem";

type TierFrameSize = "sm" | "md" | "lg";

type TierFrameProps = {
  tier: Tier;
  /** Matches the `Avatar` inside: `sm` 32px, `md` 40px, `lg` 72px. */
  size?: TierFrameSize;
  /** The `Avatar`. */
  children: ReactNode;
  className?: string;
};

// Whole class strings, so Tailwind finds them. The badge is the flat emblem at 16, 16 and 24px.
const RING: Record<Tier, string> = {
  bronze: "border-tier-bronze",
  silver: "border-tier-silver",
  gold: "border-tier-gold",
  platinum: "border-tier-platinum",
  diamond: "border-tier-diamond",
};
const BADGE: Record<TierFrameSize, { box: string; emblem: number }> = {
  sm: { box: "-end-2 -bottom-2", emblem: 16 },
  md: { box: "-end-2 -bottom-2", emblem: 16 },
  lg: { box: "-end-1.5 -bottom-1.5", emblem: 24 },
};

/**
 * A 2px tier-coloured ring around an `Avatar`, 2px of the surface between, and the tier's emblem as a badge on the
 * corner. Decorative and `aria-hidden`: the row or header beside it says the tier in words. Home layer.
 */
export function TierFrame({ tier, size = "md", children, className }: TierFrameProps) {
  const badge = BADGE[size];
  return (
    <span aria-hidden="true" className={cn("relative inline-grid shrink-0 rounded-full border-2 p-0.5", RING[tier], className)}>
      {children}
      <span className={cn("absolute grid place-items-center rounded-full bg-bg p-0.5", badge.box)}>
        <TierEmblem tier={tier} size={badge.emblem} decorative />
      </span>
    </span>
  );
}

export type { TierFrameProps, TierFrameSize };
