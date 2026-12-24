import { useReducer } from "react";
import { leaveHome } from "../api/api";
import { useSubmitOnce } from "../../../shared/ui/useSubmitOnce";
import { useToast } from "../../../shared/ui/useToast";
import { leaveReducer } from "../logic/leaveFlow";

/**
 * Wires the leave flow to React, for the Home `homeId` on screen. `onLeft` is called once the Resident is out of the
 * Home; `onMoved`, after a Toast, when they live in another by now and nothing changed.
 */
export function useLeaveHome(homeId: string, onLeft: () => void, onMoved: () => void) {
  const toast = useToast();
  const [state, dispatch] = useReducer(leaveReducer, { kind: "closed" });

  // Destructive, so the guard ignores a second tap in the same tick, before the dialog has rendered "leaving".
  const { run: confirm } = useSubmitOnce(async () => {
    if (state.kind !== "confirming") return;
    dispatch({ type: "confirm" });
    const result = await leaveHome(homeId);
    // A Home that is already gone (none) is the outcome the Resident asked for.
    if (result.kind === "ok" || result.kind === "none") {
      dispatch({ type: "done" });
      onLeft();
    } else if (result.kind === "moved") {
      dispatch({ type: "done" });
      toast.show({ messageKey: "home.moved", tone: "error" });
      onMoved();
    } else {
      dispatch({ type: "failed", reason: result.kind });
    }
  });

  return {
    state,
    open: () => dispatch({ type: "open" }),
    cancel: () => dispatch({ type: "cancel" }),
    confirm,
  };
}
