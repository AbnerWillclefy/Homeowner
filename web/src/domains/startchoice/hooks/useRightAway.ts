import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { planMyDay, type DayPlan } from "../../dayplan/api/api";
import { writeAcceptedAnswer } from "../../dayplan/logic/planCache";
import { clearStartChoice } from "../logic/pendingStartChoice";
import { useSubmitOnce } from "../../../shared/ui/useSubmitOnce";

export type RightAwayState =
  | { kind: "idle" }
  | { kind: "planning" }
  | { kind: "failed"; reason: "offline" | "error" | "not-signed-in" }
  | { kind: "done"; plan: DayPlan };

/** "Get my tasks right away": one call at a time, so a double tap never sends two. */
export function useRightAway() {
  const queryClient = useQueryClient();
  const [state, setState] = useState<RightAwayState>({ kind: "idle" });

  const { run: start } = useSubmitOnce(async () => {
    setState({ kind: "planning" });
    const result = await planMyDay();
    if (result.kind === "ok") {
      // Answered: a reload while the result is on screen must not ask again.
      clearStartChoice();
      // The plan the call answered goes into the cache, so Today shows it without a read of its own.
      await writeAcceptedAnswer(queryClient, result.plan);
      setState({ kind: "done", plan: result.plan });
    } else {
      // A 404 means the Home went away under us: nothing to plan, so it reads as a failure.
      setState({ kind: "failed", reason: result.kind === "none" ? "error" : result.kind });
    }
  });

  return { state, start };
}
