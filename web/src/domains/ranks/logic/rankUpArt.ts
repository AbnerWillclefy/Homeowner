import { TIERS, type Tier } from "../api/api";

/** The moment's drawing, in the artboard's 224 x 224 box: one layer more per tier, so the climb reads in the picture. */
export interface RankUpArt {
  /** The outline that draws in around the emblem: one corner per tier corner. */
  rim: string;
  halo: boolean;
  /** Dots that orbit (Ouro and up). */
  dots: { x: number; y: number }[] | null;
  /** Rays (Platina and up), each a line. */
  rays: { x1: number; y1: number; x2: number; y2: number }[] | null;
  /** Sparkles (Diamante), each a four-point star path. */
  sparks: string[] | null;
}

const at = (r: number, deg: number): [number, number] => [112 + r * Math.cos((deg * Math.PI) / 180), 112 + r * Math.sin((deg * Math.PI) / 180)];
const round = (v: number) => Math.round(v * 10) / 10;
const star = (cx: number, cy: number, s: number) =>
  `M${cx},${cy - s} Q${cx},${cy} ${cx + s},${cy} Q${cx},${cy} ${cx},${cy + s} Q${cx},${cy} ${cx - s},${cy} Q${cx},${cy} ${cx},${cy - s}Z`;

/** `tier` is never Bronze here (the moment is for a rise), but Bronze simply draws the outline alone. */
export function rankUpArt(tier: Tier): RankUpArt {
  const level = TIERS.indexOf(tier);
  const n = level + 3;
  // The same radius as the emblem's outer corner plus its stroke, 12 further out; the square starts flat.
  const radius = 72 * 0.92 * (n === 3 ? 1.05 : 1) + 4 * 0.72 + 12;
  const rim = Array.from({ length: n }, (_, k) => at(radius, (n === 4 ? -135 : -90) + (360 / n) * k).map((v) => round(v)).join(",")).join(" ");
  return {
    rim,
    halo: level >= 1,
    dots: level >= 2 ? [0, 60, 120, 180, 240, 300].map((d) => at(104, d - 90)).map(([x, y]) => ({ x: round(x), y: round(y) })) : null,
    rays:
      level >= 3
        ? Array.from({ length: 12 }, (_, k) => {
            const [x1, y1] = at(k % 2 ? 94 : 90, k * 30);
            const [x2, y2] = at(k % 2 ? 100 : 108, k * 30);
            return { x1: round(x1), y1: round(y1), x2: round(x2), y2: round(y2) };
          })
        : null,
    sparks: level >= 4 ? [[300, 10], [0, 8], [120, 10], [180, 8]].map(([deg, s]) => { const [x, y] = at(120, deg!); return star(round(x), round(y), s!); }) : null,
  };
}
