import { queryOptions } from "@tanstack/react-query";
import { toQueryData } from "../../../shared/query/ApiFailure";
import { refetchUnlessSucceeded } from "../../../shared/query/queryClient";
import { getRank, getRanking, type Rank, type Ranking } from "./api";

/** `GET /me/rank`. It belongs to the User, not to a Home: Points follow them across Homes. */
export const rankKey = ["me", "rank"] as const;

/** The caller's rank. The queryFn throws an `ApiFailure` on a failed call. */
export const rankQuery = queryOptions({
  queryKey: rankKey,
  queryFn: async (): Promise<Rank> => toQueryData(await getRank()).rank,
  refetchOnMount: refetchUnlessSucceeded,
});

/** `GET /ranking`: the top 50 of every Home and the caller's own row. Not under `me`: it is read by everyone who opens the screen, and a nickname write refreshes it. */
export const rankingKey = ["ranking"] as const;

/** The global ranking. The queryFn throws an `ApiFailure` on a failed call. */
export const rankingQuery = queryOptions({
  queryKey: rankingKey,
  queryFn: async (): Promise<Ranking> => toQueryData(await getRanking()).ranking,
});
