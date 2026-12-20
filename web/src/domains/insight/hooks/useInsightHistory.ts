import { useInfiniteQuery } from "@tanstack/react-query";
import { insightHistoryQuery } from "../api/queries";

/**
 * The Resident's weekly insights in pages that load as the end is reached, newest first. `failed` is a first page that
 * did not load; `refreshing` is a refetch of pages on screen; `moreFailed` is a later one, with the loaded entries still in `entries`.
 */
export function useInsightHistory() {
  const query = useInfiniteQuery(insightHistoryQuery);
  const pages = query.data?.pages;
  return {
    entries: pages?.flatMap((page) => page.entries) ?? [],
    loading: pages === undefined && !query.isError,
    refreshing: pages !== undefined && query.isFetching && !query.isFetchingNextPage,
    failed: pages === undefined && query.isError,
    moreFailed: pages !== undefined && query.isFetchNextPageError,
    hasNext: query.hasNextPage,
    fetchingNext: query.isFetchingNextPage,
    fetchNext: () => void query.fetchNextPage(),
    retry: () => void query.refetch(),
  };
}
