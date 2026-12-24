import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { invalidateDayPlan, invalidateRank } from "../logic/planCache";
import { forgetLeftWrite, hasLeftWrite } from "../logic/leftWrite";

// shortcut: two fixed delays; a write that takes longer than the last one shows on the next read (focus, reload).
const DELAYS_MS = [1_000, 5_000];

/** After a reload with a write still on its way, reads the Day Plan and the rank again once the server has had time. */
export function useReadAfterReload(): void {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!hasLeftWrite()) return;
    const timers = DELAYS_MS.map((delay) =>
      setTimeout(() => {
        void invalidateDayPlan(queryClient);
        void invalidateRank(queryClient);
        if (delay === DELAYS_MS.at(-1)) forgetLeftWrite();
      }, delay),
    );
    return () => timers.forEach(clearTimeout);
  }, [queryClient]);
}
