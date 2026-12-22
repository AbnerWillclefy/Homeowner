import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef, useState } from "react";
import { useUndoFlush } from "../../../shared/undo/useUndoable";
import { dismissInsight } from "../api/api";
import { currentInsightKey, insightHistoryKey } from "../api/queries";

/**
 * Dismisses the week's insight. A held undoable write goes first (`useUndoFlush`), so this one never overtakes it.
 * On 204 the cached insight becomes null, so the card goes and the next read agrees, and `onDismissed` runs. On any
 * other answer the card stays and `failed` is true until the next try. One call at a time.
 */
export function useDismissInsight(weekStart: string, onDismissed: () => void) {
  const client = useQueryClient();
  const flush = useUndoFlush();
  const [dismissing, setDismissing] = useState(false);
  const [failed, setFailed] = useState(false);
  const inFlight = useRef(false);

  const dismiss = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setDismissing(true);
    setFailed(false);
    try {
      await flush();
      const result = await dismissInsight(weekStart);
      if (result.kind === "ok") {
        client.setQueryData(currentInsightKey, null);
        void client.invalidateQueries({ queryKey: insightHistoryKey });
        onDismissed();
      } else {
        setFailed(true);
      }
    } finally {
      inFlight.current = false;
      setDismissing(false);
    }
  }, [client, flush, weekStart, onDismissed]);

  return { dismiss, dismissing, failed };
}
