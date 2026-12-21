import { onlineManager, type QueryClient } from "@tanstack/react-query";
import { ApiFailure } from "./ApiFailure";

// Three passes inside the 8 s a Resident waits: TanStack's own read at the `online` event often fails again while the
// connection is still settling, and with `retry: false` nothing else would run.
export const RECONNECT_PASS_DELAYS_MS = [1000, 2000, 4000];

/** Reads again, a few times and then stops, the active reads that failed offline once the connection returns. Returns the unsubscribe. */
export function refetchOfflineReadsOnReconnect(client: QueryClient): () => void {
  let timers: ReturnType<typeof setTimeout>[] = [];
  const clear = () => {
    timers.forEach(clearTimeout);
    timers = [];
  };
  const pass = () =>
    void client.refetchQueries({
      type: "active",
      fetchStatus: "idle", // leave the read TanStack sent itself running
      predicate: (query) => query.state.status === "error" && query.state.error instanceof ApiFailure && query.state.error.kind === "offline",
    });
  const unsubscribe = onlineManager.subscribe((online) => {
    clear();
    if (online) timers = RECONNECT_PASS_DELAYS_MS.map((ms) => setTimeout(pass, ms));
  });
  return () => {
    unsubscribe();
    clear();
  };
}
