import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { correctAmount, type FieldCodes } from "../api";
import { pantryKey } from "./usePantry";

export type CorrectOutcome = { kind: "ok" } | { kind: "fields"; fields: FieldCodes } | { kind: "failed" };

/**
 * Corrects one purchase's amount. The duration, the Pantry row, the item's history and the Shopping list's quantity all
 * move with it, and all sit under `pantryKey`, so one invalidation reads them again. A refused or missing line is read
 * again too: it was changed on another device.
 */
export function useCorrectAmount() {
  const client = useQueryClient();
  return useCallback(
    async (receiptId: string, n: number, amountMilli: number): Promise<CorrectOutcome> => {
      const result = await correctAmount(receiptId, n, amountMilli);
      if (result.kind !== "error") await client.invalidateQueries({ queryKey: pantryKey });
      if (result.kind === "ok" || result.kind === "fields") return result;
      return { kind: "failed" };
    },
    [client],
  );
}
