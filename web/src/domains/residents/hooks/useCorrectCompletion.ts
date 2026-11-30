import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { correctCompletion, type CorrectionBody } from "../api/api";
import { writeMovedCompletion } from "../logic/completionCache";

/**
 * Corrects a Completion's time, Residents or both. `correct` resolves with the API's answer (it never throws),
 * and on `ok` the caches follow (see `writeMovedCompletion`). It is a plain call, not a mutation of this
 * component: Desfazer sends it again after the screen that asked may be gone.
 */
export function useCorrectCompletion() {
  const client = useQueryClient();
  const correct = useCallback(
    async ({ id, body }: { id: string; body: CorrectionBody }) => {
      const result = await correctCompletion(id, body);
      if (result.kind === "ok") await writeMovedCompletion(client, result.resident);
      return result;
    },
    [client],
  );
  return { correct };
}
