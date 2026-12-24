import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getHealth, type HealthResult } from "../api/healthApi";

export type HealthState = { kind: "loading" } | HealthResult;

/**
 * Checks `/healthz` once per load, and again on Retry or when the browser comes back online (not on `offline`: Today has
 * its own banner). A read that succeeds also clears `unreachable`; `unavailable`, the API's own answer, stays.
 */
export function useHealth(): { state: HealthState; retry: () => void } {
  const [state, setState] = useState<HealthState>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const client = useQueryClient();
  // Whether a read succeeded since the current check began: it may finish before a slow check times out.
  const readSucceeded = useRef(false);

  useEffect(
    () =>
      client.getQueryCache().subscribe((event) => {
        // `manual` is `setQueryData`: an optimistic write proves nothing about the server.
        if (event.type !== "updated" || event.action.type !== "success" || event.action.manual) return;
        readSucceeded.current = true;
        setState((current) => (current.kind === "unreachable" ? { kind: "ok" } : current));
      }),
    [client],
  );

  useEffect(() => {
    const controller = new AbortController();
    readSucceeded.current = false;
    setState({ kind: "loading" });
    getHealth(controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      setState(result.kind === "unreachable" && readSucceeded.current ? { kind: "ok" } : result);
    });
    return () => controller.abort();
  }, [attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  useEffect(() => {
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [retry]);
  return { state, retry };
}
