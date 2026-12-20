import { cn } from "../lib/cn";

type Tier = "bronze" | "silver" | "gold" | "platinum" | "diamond";

type TierEmblemProps = {
  tier: Tier;
  /** Drawn size in px (16 to 56 in the artboards), set in `rem` so it follows the text size. */
  size?: number;
  className?: string;
} & (
  | {
      /** Required unless decorative: the accessible name, such as "Nível Ouro". */
      label: string;
      decorative?: never;
    }
  | {
      /** True when the tier is written beside the emblem: it is then `aria-hidden`. */
      decorative: true;
      label?: never;
    }
);

/** The corner count is the tier, so the order reads without colour. */
const CORNERS: Record<Tier, number> = { bronze: 3, silver: 4, gold: 5, platinum: 6, diamond: 7 };

// Whole class strings, so Tailwind finds them.
const INK: Record<Tier, string> = {
  bronze: "fill-tier-bronze stroke-tier-bronze",
  silver: "fill-tier-silver stroke-tier-silver",
  gold: "fill-tier-gold stroke-tier-gold",
  platinum: "fill-tier-platinum stroke-tier-platinum",
  diamond: "fill-tier-diamond stroke-tier-diamond",
};

/** The points of a regular polygon of `n` corners in a 100 x 100 box, `k` of the full radius. */
function polygon(n: number, k: number): string {
  const radius = k * 44 * (n === 3 ? 1.05 : 1) * 0.92;
  // The square starts at -135 degrees so it sits flat; the others point up.
  const start = n === 4 ? -135 : -90;
  return Array.from({ length: n }, (_, i) => {
    const angle = ((start + (360 / n) * i) * Math.PI) / 180;
    return `${(50 + radius * Math.cos(angle)).toFixed(1)},${(50 + radius * Math.sin(angle)).toFixed(1)}`;
  }).join(" ");
}

/** A flat polygon whose corner count is the tier (Bronze 3 to Diamante 7), with no numeral inside. Home layer. */
export function TierEmblem({ tier, size = 24, label, decorative, className }: TierEmblemProps) {
  const n = CORNERS[tier];
  return (
    <svg
      viewBox="0 0 100 100"
      style={{ width: `${size / 16}rem`, height: `${size / 16}rem` }}
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : label}
      aria-hidden={decorative ? true : undefined}
      focusable="false"
      className={cn("block shrink-0", className)}
    >
      <polygon points={polygon(n, 1)} strokeWidth={8} strokeLinejoin="round" className={INK[tier]} />
      <polygon points={polygon(n, 0.58)} fill="none" strokeWidth={3} strokeLinejoin="round" className="stroke-surface/40" />
    </svg>
  );
}

export type { Tier, TierEmblemProps };
