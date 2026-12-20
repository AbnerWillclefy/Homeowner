import type { MessageKey } from "../../../shared/i18n";
import type { Tier } from "../api/api";

/** The catalog key of each tier's name, whole, so the catalog check finds each one read. */
export const TIER_KEY = {
  bronze: "rank.tier.bronze",
  silver: "rank.tier.silver",
  gold: "rank.tier.gold",
  platinum: "rank.tier.platinum",
  diamond: "rank.tier.diamond",
} as const satisfies Record<Tier, MessageKey>;
