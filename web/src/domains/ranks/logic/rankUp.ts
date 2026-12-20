import { TIERS, type Rank, type Tier } from "../api/api";

export interface RankUp {
  tier: Tier;
  /** The rise passed a tier: the moment says "from" two tiers down, as the artboard does. */
  skipped: boolean;
}

/**
 * Whether the rank-up moment plays: the tier is above the last one seen, the Resident has points, and this session
 * has not shown that tier yet. Never on equal (a second device), a drop, or a new Resident (Bronze, 0 points).
 * Bronze is never shown: it is the floor, so it can never be above `seenTier`.
 */
export function rankUpOf({ tier, seenTier, points }: Rank, shown: ReadonlySet<Tier>): RankUp | null {
  const gap = TIERS.indexOf(tier) - TIERS.indexOf(seenTier);
  if (points === 0 || gap <= 0 || shown.has(tier)) return null;
  return { tier, skipped: gap >= 2 };
}
