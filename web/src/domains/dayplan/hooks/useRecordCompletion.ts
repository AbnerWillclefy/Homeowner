import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useShell } from "../../../app/components/ShellContext";
import { useUndoFlush } from "../../../shared/undo/useUndoable";
import { residentsKey } from "../../residents/api/queries";
import { rankKey } from "../../ranks/api/queries";
import { streakKey } from "../../streak/api/queries";
import { recordCompletion, type RecordResult } from "../api/api";
import { dayPlanKey } from "../api/queries";
import { homeToday } from "../logic/markDone";

/**
 * Records a Completion of a Chore for today, by the named Residents (`record`). It is sent at once, outside the
 * ADR 0029 hold, because the who-did-it picker is its confirmation; a held Recusar or Concluir goes first, so
 * the server sees them in the order the Resident did them. "Today" is the Home's day, worked out when it is sent.
 * Whatever the answer, the Day Plan, the Streak, the rank and the Residents' pages are marked stale: a 409 means the screen
 * was behind, and an accepted write moves the Task to its Resident's done list. `writing` is true while it runs.
 */
export function useRecordCompletion() {
  const queryClient = useQueryClient();
  const flushHeld = useUndoFlush();
  const { home } = useShell();
  const zone = home.state.kind === "ready" ? home.state.home.timezone : null;
  const mutation = useMutation({
    mutationFn: async ({ choreId, residentIds }: { choreId: string; residentIds: string[] }): Promise<RecordResult> => {
      // No Home yet, so no day to name: the Sheet only exists with one, so this is a failed send, not a guess.
      if (zone === null) return { kind: "error" };
      await flushHeld();
      return recordCompletion(choreId, { on: homeToday(zone), residentIds });
    },
    onSettled: () => Promise.all([dayPlanKey, streakKey, rankKey, residentsKey].map((queryKey) => queryClient.invalidateQueries({ queryKey }))),
  });
  return { record: (choreId: string, residentIds: string[]) => mutation.mutateAsync({ choreId, residentIds }), writing: mutation.isPending };
}
