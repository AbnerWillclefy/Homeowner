import { queryOptions } from "@tanstack/react-query";
import { toQueryData } from "../../../shared/query/ApiFailure";
import { refetchUnlessSucceeded } from "../../../shared/query/queryClient";
import { getRank, type Rank } from "./api";

/** `GET /me/rank`. It belongs to the User, not to a Home: Points follow them across Homes. */
export const rankKey = ["me", "rank"] as const;

/** The caller's rank. The queryFn throws an `ApiFailure` on a failed call. */
export const rankQuery = queryOptions({
  queryKey: rankKey,
  queryFn: async (): Promise<Rank> => toQueryData(await getRank()).rank,
  refetchOnMount: refetchUnlessSucceeded,
});
