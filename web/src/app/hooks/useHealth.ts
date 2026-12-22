import { useCallback, useEffect, useState } from "react";
import { getHealth, type HealthResult } from "../api/healthApi";

export type HealthState = { kind: "loading" } | HealthResult;

/** Checks `/healthz` once per load, and again on Retry or when the browser comes back online (not on `offline`: Today has its own banner). */
export function useHealth(): { state: HealthState; retry: () => void } {
  const [state, setState] = useState<HealthState>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState({ kind: "loading" });
    getHealth(controller.signal).then((result) => {
      if (!controller.signal.aborted) setState(result);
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
