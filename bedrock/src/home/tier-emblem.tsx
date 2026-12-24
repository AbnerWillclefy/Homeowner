import { cn } from "../lib/cn";

type Tier = "bronze" | "silver" | "gold" | "platinum" | "diamond";

type TierEmblemProps = {
  tier: Tier;
  /** Drawn size in px (16 to 56 in the artboards), set in `rem` so it follows the text size, up to the same share of the screen as at 320px. */
  size?: number;
  className?: string;
  /** The rank-up moment's cut stone: one facet per corner lit from the top left, Bronze dull and Diamante brightest. */
  shaded?: boolean;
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

/** How strongly the facets are lit and how bright the glint is, so the order also reads in the light. */
const LIGHT: Record<Tier, { amp: number; shine: number }> = {
  bronze: { amp: 0.14, shine: 0.1 },
  silver: { amp: 0.22, shine: 0.2 },
  gold: { amp: 0.28, shine: 0.3 },
  platinum: { amp: 0.34, shine: 0.4 },
  diamond: { amp: 0.42, shine: 0.55 },
};

// Whole class strings, so Tailwind finds them.
const INK: Record<Tier, string> = {
  bronze: "fill-tier-bronze stroke-tier-bronze",
  silver: "fill-tier-silver stroke-tier-silver",
  gold: "fill-tier-gold stroke-tier-gold",
  platinum: "fill-tier-platinum stroke-tier-platinum",
  diamond: "fill-tier-diamond stroke-tier-diamond",
};

/** Corner `i` of a regular polygon of `n` corners in a 100 x 100 box, `k` of the full radius. */
function corner(n: number, k: number, i: number): [number, number] {
  const radius = k * 44 * (n === 3 ? 1.05 : 1) * 0.92;
  // The square starts at -135 degrees so it sits flat; the others point up.
  const angle = (((n === 4 ? -135 : -90) + (360 / n) * i) * Math.PI) / 180;
  return [50 + radius * Math.cos(angle), 50 + radius * Math.sin(angle)];
}
const point = ([x, y]: [number, number]) => `${x.toFixed(1)},${y.toFixed(1)}`;

/** The points of a regular polygon of `n` corners, `k` of the full radius. */
const polygon = (n: number, k: number) => Array.from({ length: n }, (_, i) => point(corner(n, k, i))).join(" ");

/** One triangle from the centre per corner; the one facing the top left is white at full strength, the one facing away black. */
function facets(n: number, amp: number) {
  const start = n === 4 ? -135 : -90;
  return Array.from({ length: n }, (_, i) => {
    const mid = ((start + (360 / n) * (i + 0.5)) * Math.PI) / 180;
    const lit = Math.cos(mid + (135 * Math.PI) / 180);
    return {
      points: ["50,50", point(corner(n, 1, i)), point(corner(n, 1, i + 1))].join(" "),
      ink: lit >= 0 ? "#fff" : "#000",
      alpha: Math.abs(lit) * amp,
    };
  });
}

/** A flat polygon whose corner count is the tier (Bronze 3 to Diamante 7), with no numeral inside. Home layer. */
export function TierEmblem({ tier, size = 24, label, decorative, className, shaded }: TierEmblemProps) {
  const n = CORNERS[tier];
  // Bounded as web's spacing step is, so at large text the badge does not outgrow the Avatar it sits on (#1462).
  const side = `min(${size / 16}rem, ${size * 0.3125}vw)`;
  return (
    <svg
      viewBox="0 0 100 100"
      style={{ width: side, height: side }}
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : label}
      aria-hidden={decorative ? true : undefined}
      focusable="false"
      className={cn("block shrink-0", className)}
    >
      <polygon points={polygon(n, 1)} strokeWidth={8} strokeLinejoin="round" className={INK[tier]} />
      {shaded ? (
        <>
          {facets(n, LIGHT[tier].amp).map((facet) => (
            <polygon key={facet.points} points={facet.points} fill={facet.ink} fillOpacity={facet.alpha} stroke="none" data-facet="" />
          ))}
          <ellipse cx={38} cy={34} rx={9} ry={5} transform="rotate(-35 38 34)" fill="#fff" fillOpacity={LIGHT[tier].shine} />
        </>
      ) : (
        <polygon points={polygon(n, 0.58)} fill="none" strokeWidth={3} strokeLinejoin="round" className="stroke-surface/40" />
      )}
    </svg>
  );
}

export type { Tier, TierEmblemProps };
