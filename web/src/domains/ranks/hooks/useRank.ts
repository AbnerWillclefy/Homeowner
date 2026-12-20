import { useQuery } from "@tanstack/react-query";
import type { Rank } from "../api/api";
import { rankQuery } from "../api/queries";

/** How long a rank read counts as fresh, so the launch read is not repeated when the Shell mounts (as `useStreak`). */
const LAUNCH_READ_FRESH_MS = 5_000;

export interface RankState {
  rank: Rank | null;
  /** True until the first answer, of any kind, arrives. A refetch later never sets it again. */
  loading: boolean;
}

/**
 * The signed-in Resident's Points and Tier from the query cache: Today's chip shows the last one at once and a
 * refetch runs behind it. A Completion invalidates it (`useRecordCompletion`), so it moves without polling. The
 * rank is secondary: after a failure `rank` is null and the chip's slot stays empty at its size. Mounted in the Shell,
 * which is up before the Home is known, so it reads only when `hasHome` is true, as `useStreak` did: the chip is
 * Today's and Today needs a Home. Without one `loading` is false and `rank` is null. The key is the User's, not the
 * Home's: Points follow the User across Homes.
 */
export function useRank(hasHome: boolean): RankState {
  const query = useQuery({ ...rankQuery, enabled: hasHome, staleTime: LAUNCH_READ_FRESH_MS });
  return { rank: query.data ?? null, loading: query.isPending && query.fetchStatus !== "idle" };
}
