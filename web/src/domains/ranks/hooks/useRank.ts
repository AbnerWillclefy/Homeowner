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
 * rank is secondary: after a failure `rank` is null and the chip's slot stays empty at its size. Unlike the Streak
 * it needs no Home, since Points follow the User across Homes.
 */
export function useRank(): RankState {
  const query = useQuery({ ...rankQuery, staleTime: LAUNCH_READ_FRESH_MS });
  return { rank: query.data ?? null, loading: query.isPending && query.fetchStatus !== "idle" };
}
