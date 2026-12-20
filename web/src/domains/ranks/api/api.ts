import { authedRequest } from "../../auth/api/client";

export const TIERS = ["bronze", "silver", "gold", "platinum", "diamond"] as const;
export type Tier = (typeof TIERS)[number];

/** The signed-in Resident's own Points and Tier, from `GET /me/rank`. Housemates never get Points. */
export interface Rank {
  points: number;
  tier: Tier;
  /** Null at the top tier. */
  nextTier: Tier | null;
  /** Points to `nextTier`; null at the top tier. */
  toNextTier: number | null;
  /** A Home-local day, YYYY-MM-DD, while the Tier is protected; else null. */
  protectedUntil: string | null;
}

export type RankResult = { kind: "ok"; rank: Rank } | { kind: "not-signed-in" } | { kind: "offline" } | { kind: "error" };

export const isTier = (value: unknown): value is Tier => TIERS.some((tier) => tier === value);
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;

function parseRank(body: unknown): Rank | null {
  if (typeof body !== "object" || body === null) return null;
  const { points, tier, nextTier, toNextTier, protectedUntil } = body as Record<string, unknown>;
  if (!isCount(points) || !isTier(tier)) return null;
  // The two fields go together: a next tier with no distance (or the reverse) cannot be drawn.
  if (nextTier == null || toNextTier == null) {
    if (nextTier != null || toNextTier != null) return null;
    return { points, tier, nextTier: null, toNextTier: null, protectedUntil: parseDay(protectedUntil) };
  }
  if (!isTier(nextTier) || !isCount(toNextTier)) return null;
  return { points, tier, nextTier, toNextTier, protectedUntil: parseDay(protectedUntil) };
}

const parseDay = (value: unknown): string | null => (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null);

/** Reads `GET /me/rank`. It needs no Home: the API answers 200 with the Points the User has. */
export async function getRank(): Promise<RankResult> {
  try {
    const result = await authedRequest({ url: "/me/rank" });
    if (result.kind === "not-signed-in") return result;
    if (result.response.status !== 200) return { kind: "error" };
    const rank = parseRank(result.response.data);
    return rank ? { kind: "ok", rank } : { kind: "error" };
  } catch {
    return { kind: "offline" };
  }
}
