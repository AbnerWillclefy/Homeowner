import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { viewOf } from "../../../shared/query/view";
import { rankingQuery } from "../api/queries";

/**
 * The global ranking from the query cache, as the screen shows it: loading, failed (with Retry) or ready. A write to
 * the nickname updates and invalidates this entry, so the screen follows with no other request. `updatedAt` is when
 * the data last arrived, for "Mostrando o ranking de 10:42" while offline.
 */
export function useRanking() {
  const query = useQuery(rankingQuery);
  const { state, refreshing } = viewOf(query);
  const { refetch } = query;
  const retry = useCallback(() => void refetch(), [refetch]);
  return { state, refreshing, retry, updatedAt: query.dataUpdatedAt };
}
