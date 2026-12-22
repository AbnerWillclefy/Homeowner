import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import { toQueryData } from "../../../shared/query/ApiFailure";
import { refetchUnlessSucceeded } from "../../../shared/query/queryClient";
import { getCurrentInsight, getInsightHistory, type Insight, type InsightHistoryPage } from "./api";

/** `GET /home/insights/current`, under the Home's key so leaving or joining a Home forgets it. */
export const currentInsightKey = ["home", "insights", "current"] as const;

/** This week's insight, or null when there is none or it was dismissed. The queryFn throws an `ApiFailure` on a failed call. */
export const currentInsightQuery = queryOptions({
  queryKey: currentInsightKey,
  queryFn: async (): Promise<Insight | null> => toQueryData(await getCurrentInsight())?.insight ?? null,
  refetchOnMount: refetchUnlessSucceeded,
});

/**
 * `GET /home/insights`, under the Home's key so a join or leave clears it: a Resident who rejoins is a new Resident
 * with no history (ADR 0013). Dismissing on Today only changes `dismissed`, so it invalidates this key.
 */
export const insightHistoryKey = ["home", "insights", "history"] as const;

/** The history in pages, newest first: each page's `next` is the next page's `before`. A failed call throws an `ApiFailure`. */
export const insightHistoryQuery = infiniteQueryOptions({
  queryKey: insightHistoryKey,
  initialPageParam: undefined as string | undefined,
  queryFn: async ({ pageParam }): Promise<InsightHistoryPage> => {
    const { entries, next } = toQueryData(await getInsightHistory(pageParam));
    return { entries, next };
  },
  getNextPageParam: (last) => last.next ?? undefined,
});
