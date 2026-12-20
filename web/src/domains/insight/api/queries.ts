import { infiniteQueryOptions } from "@tanstack/react-query";
import { toQueryData } from "../../../shared/query/ApiFailure";
import { getInsightHistory, type InsightHistoryPage } from "./api";

/**
 * `GET /home/insights`, under the Home's key so a join or leave clears it: a Resident who rejoins is a new Resident
 * with no history (ADR 0013). Dismissing on Today only changes `dismissed`, so it invalidates this key.
 */
/** @internal used only by tests or e2e/ */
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
