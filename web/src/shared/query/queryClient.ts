import { onlineManager, QueryClient, type Query } from "@tanstack/react-query";

/**
 * The `refetchOnMount` rule for `GET /me` and the launch reads (ADR 0013, ADR 0016): read on mount only when the
 * entry has not yet succeeded or a write has invalidated it, so data the app already fetched is not requested a second time. Window focus still
 * refreshes it. The cost is that returning to a screen no longer reads the server on mount (see ADR 0016).
 */
export const refetchUnlessSucceeded = (query: { state: Pick<Query["state"], "status" | "isInvalidated"> }): boolean =>
  query.state.status !== "success" || query.state.isInvalidated;

/**
 * The defaults for every query and mutation (ADR 0013). Queries are stale at once, so opening a screen or
 * resuming the PWA reads the server again; a failure shows Retry instead of retrying in the background,
 * except that a read that failed because the browser was offline is read again when the connection returns
 * (`reconnect.ts`).
 * `networkMode: "always"` keeps the queryFn running while `navigator.onLine` is false: the default "online"
 * would pause it and leave the skeleton up forever, where the API client reports "offline" for the alert.
 * `onlineManager` starts as online whatever the browser says and only follows `online`/`offline` events, so a launch
 * while offline would never see the reconnect: it starts from `navigator.onLine` (only `false` is reliable) so
 * `refetchOnReconnect` refetches the failed launch reads when the connection returns. It is set to true here because
 * TanStack defaults it to false under `networkMode: "always"`.
 */
export function createQueryClient(): QueryClient {
  onlineManager.setOnline(navigator.onLine !== false);
  return new QueryClient({
    defaultOptions: {
      queries: { staleTime: 0, refetchOnMount: true, refetchOnWindowFocus: true, refetchOnReconnect: true, retry: false, networkMode: "always" },
      mutations: { retry: false, networkMode: "always" },
    },
  });
}
