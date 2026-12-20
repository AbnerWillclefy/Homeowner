import { useQuery } from "@tanstack/react-query";
import { viewOf } from "../../../shared/query/view";
import { currentInsightQuery } from "../api/queries";

/**
 * This week's insight from the query cache, as a view state: `ready` with the entry, or with null when there is
 * none or it was dismissed. The launch wave (ADR 0016) fills it, so Today's one swap includes it. A failed read is
 * `failed`, which Today counts as answered and shows nothing for.
 */
export function useCurrentInsight() {
  return viewOf(useQuery(currentInsightQuery)).state;
}
