import { ArrowLeft, CircleCheck, type LucideIcon } from "lucide-react";

interface Props {
  /** A round badge on the house's corner: what this step is about (a mail for the code, a key for a new password). */
  badge?: LucideIcon;
  /** The step is finished: the badge is a check in the brand's colours, and confetti falls once behind the house. */
  done?: boolean;
  /** The way back, drawn on the hero's corner as the artboards do. */
  back?: { label: string; onClick(): void; disabled?: boolean };
}

/** The artboard's eight pieces: x, y, turn and fill. Each starts 150ms after the one before. */
const CONFETTI = [
  [86.4, 60, 20, "fill-warning"],
  [144, 120, -30, "fill-cat-eating-out"],
  [345.6, 70, 40, "fill-cat-leisure"],
  [393.6, 150, -15, "fill-cat-education"],
  [57.6, 200, 60, "fill-cat-leisure"],
  [422.4, 240, 10, "fill-warning"],
  [288, 40, -50, "fill-cat-eating-out"],
  [192, 30, 30, "fill-cat-education"],
] as const;

/**
 * What the entry hero shows (the artboards' `en-hero`, Homeowner's house): clouds, sparkles and a small house, drawn
 * with token colours so both themes follow by token swap, no mascot. The drawing is decoration (`aria-hidden`); the
 * wordmark is a brand name and is not translated. It fills the hero's block, so the layout's own `svg` sizing does
 * not apply to it.
 */
export function EntryIllustration({ badge, done, back }: Props) {
  const Badge = done ? CircleCheck : badge;
  return (
    <div className="absolute inset-0">
      <svg viewBox="0 0 480 400" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className="absolute inset-0 size-full">
        <g className="fill-[color-mix(in_srgb,var(--brand)_40%,var(--hero))] opacity-70">
          <circle cx="30" cy="92" r="34" />
          <circle cx="84" cy="70" r="46" />
          <circle cx="136" cy="94" r="30" />
          <rect x="-10" y="92" width="170" height="32" rx="16" />
          <circle cx="370" cy="128" r="28" />
          <circle cx="418" cy="104" r="42" />
          <circle cx="466" cy="126" r="30" />
          <rect x="340" y="126" width="160" height="30" rx="15" />
        </g>
        <path d="M-20 318Q240 220 500 318" fill="none" strokeWidth="1.5" className="stroke-on-hero-muted opacity-45" />
        <path
          className="fill-on-hero"
          d="M60 181Q60 190 69 190Q60 190 60 199Q60 190 51 190Q60 190 60 181zM410 213Q410 220 417 220Q410 220 410 227Q410 220 403 220Q410 220 410 213zM360 62Q360 72 370 72Q360 72 360 82Q360 72 350 72Q360 72 360 62zM110 294Q110 300 116 300Q110 300 110 306Q110 300 104 300Q110 300 110 294zM440 322Q440 330 448 330Q440 330 440 338Q440 330 432 330Q440 330 440 322z"
        />
      </svg>
      {done && (
        <svg data-testid="confetti" viewBox="0 0 480 400" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className="absolute inset-0 size-full">
          {CONFETTI.map(([x, y, turn, fill], i) => (
            // The group falls and the rect keeps its turn: one transform on both would drop the turn.
            <g
              key={x}
              style={{ animationDelay: `${i * 150}ms` }}
              className="motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-top-[40px] motion-safe:fill-mode-both motion-safe:duration-[1400ms] motion-safe:ease-standard"
            >
              <rect x={x} y={y} width="8" height="12" rx="2" transform={`rotate(${turn} ${x + 4} ${y + 6})`} className={fill} />
            </g>
          ))}
        </svg>
      )}
      <span className="absolute inset-x-0 top-4 text-center text-lg font-bold tracking-tight text-on-hero">Homeowner</span>
      <div className="absolute left-1/2 top-[56%] aspect-6/5 h-28 -translate-x-1/2 -translate-y-1/2">
        <svg viewBox="0 0 240 200" aria-hidden="true" className="block size-full">
          <ellipse cx="120" cy="184" rx="100" ry="10" className="fill-[color-mix(in_srgb,var(--hero)_60%,black)]" />
          <rect x="148" y="44" width="18" height="40" rx="3" className="fill-hero" />
          <rect x="56" y="96" width="128" height="88" className="fill-on-hero" />
          <rect x="56" y="96" width="128" height="8" className="fill-on-hero-muted" />
          <path d="M36 104 120 34 204 104 192 112 120 52 48 112z" className="fill-brand" />
          <path d="M120 34 204 104 192 112 120 52z" className="fill-hero-line" />
          <path d="M104 184v-34a16 16 0 0 1 32 0v34z" className="fill-hero" />
          <circle cx="129" cy="166" r="2.5" className="fill-hero-line" />
          <rect x="68" y="118" width="26" height="26" rx="4" className="fill-warning" />
          <rect x="146" y="118" width="26" height="26" rx="4" className="fill-warning" />
          <path d="M81 118v26M68 131h26M159 118v26M146 131h26" strokeWidth="3" className="stroke-on-hero" />
          <circle cx="198" cy="172" r="14" className="fill-brand" />
          <circle cx="206" cy="166" r="7" className="fill-hero-line" />
          <circle cx="44" cy="176" r="10" className="fill-brand" />
          <path className="fill-on-hero-muted" d="M30 50l3 8 8 3-8 3-3 8-3-8-8-3 8-3zM214 30l2 6 6 2-6 2-2 6-2-6-6-2 6-2z" />
        </svg>
        {Badge && (
          <span
            data-testid="hero-badge"
            aria-hidden="true"
            className={`absolute -right-1 top-0 grid size-12 place-items-center rounded-full shadow-lg motion-safe:animate-in motion-safe:zoom-in-50 motion-safe:fade-in-0 motion-safe:duration-(--duration-slow) ${done ? "bg-brand text-on-brand" : "bg-on-hero text-hero"}`}
          >
            <Badge className="size-6" />
          </span>
        )}
      </div>
      {back && (
        <button
          type="button"
          onClick={back.onClick}
          disabled={back.disabled}
          aria-label={back.label}
          className="absolute left-4 top-[max(1rem,env(safe-area-inset-top))] touch-target grid size-10 cursor-pointer place-items-center rounded-md border-0 bg-on-hero text-hero focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-hero disabled:cursor-not-allowed disabled:opacity-50"
        >
          <ArrowLeft aria-hidden="true" size={20} />
        </button>
      )}
    </div>
  );
}
