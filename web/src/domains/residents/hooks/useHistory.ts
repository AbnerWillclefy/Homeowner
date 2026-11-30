import { useInfiniteQuery } from "@tanstack/react-query";
import { historyQuery, type HistoryFilters } from "../api/queries";
import { groupHistory } from "../logic/history";

/**
 * The Home's history for a set of filters, in pages that load as the Resident scrolls. `today` is the Home's date
 * from the first page. `failed` is a first page that did not load; `moreFailed` is a later one, with the loaded
 * entries still in `groups`.
 */
export function useHistory(filters: HistoryFilters) {
  const query = useInfiniteQuery(historyQuery(filters));
  const pages = query.data?.pages;
  return {
    groups: groupHistory(pages ?? []),
    today: pages?.[0]?.date,
    loading: pages === undefined && !query.isError,
    failed: pages === undefined && query.isError,
    moreFailed: pages !== undefined && query.isFetchNextPageError,
    hasNext: query.hasNextPage,
    fetchingNext: query.isFetchingNextPage,
    fetchNext: () => void query.fetchNextPage(),
    retry: () => void query.refetch(),
  };
}
