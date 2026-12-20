import { queryOptions } from "@tanstack/react-query";
import { toQueryData } from "../../../shared/query/ApiFailure";
import { refetchUnlessSucceeded } from "../../../shared/query/queryClient";
import { getCurrentInsight, type Insight } from "./api";

/** `GET /home/insights/current`, under the Home's key so leaving or joining a Home forgets it. */
export const currentInsightKey = ["home", "insights", "current"] as const;

/** This week's insight, or null when there is none or it was dismissed. The queryFn throws an `ApiFailure` on a failed call. */
export const currentInsightQuery = queryOptions({
  queryKey: currentInsightKey,
  queryFn: async (): Promise<Insight | null> => toQueryData(await getCurrentInsight())?.insight ?? null,
  refetchOnMount: refetchUnlessSucceeded,
});
