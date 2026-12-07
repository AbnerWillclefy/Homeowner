import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef, useState } from "react";
import { getMonth, patchTransaction, type MonthResponse, type Transaction, type TransactionEdit } from "../api";
import { applyEdit } from "../logic/edit";

export const monthKey = (month: string) => ["finance", "transactions", month, "rows"] as const;

type Notice = { month: string; kind: "gone" };

/** What a save came to. A failure is shown inside the panel, which stays open. */
export type EditOutcome = "ok" | "failed" | "gone" | "note-too-long";

/** How an edit ended, and the row as it was before it, which Undo puts back. */
export interface EditResult {
  outcome: EditOutcome;
  before: Transaction;
}

/** One month of Transactions, and an edit that shows at once and rolls back when the API refuses it, answering how it ended. */
export function useTransactions(month: string) {
  const client = useQueryClient();
  const query = useQuery({ queryKey: monthKey(month), queryFn: () => getMonth(month) });
  const [notice, setNotice] = useState<Notice | null>(null);
  // The ids with a write in flight, for the controls; and every write in flight, so the refetch waits for the last.
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const pending = useRef(0);

  const edit = useCallback(
    async (tx: Transaction, body: TransactionEdit): Promise<EditResult> => {
      const key = monthKey(month);
      const replace = (row: Transaction) =>
        client.setQueryData<MonthResponse>(key, (old) => old && { ...old, transactions: old.transactions.map((r) => (r.id === row.id ? row : r)) });
      const mark = (on: boolean) =>
        setBusy((ids) => {
          const next = new Set(ids);
          if (on) next.add(tx.id);
          else next.delete(tx.id);
          return next;
        });
      setNotice(null);
      pending.current += 1;
      mark(true);
      try {
        // A read in flight would put the old row back over the edit.
        await client.cancelQueries({ queryKey: key });
        replace(applyEdit(tx, body));
        const result = await patchTransaction(tx.id, body);
        let outcome: EditOutcome;
        if (result.kind === "ok") {
          replace(result.transaction);
          outcome = "ok";
        } else {
          replace(tx);
          if (result.kind === "not-found") setNotice({ month, kind: "gone" });
          outcome = result.kind === "not-found" ? "gone" : result.kind === "note-too-long" ? "note-too-long" : "failed";
        }
        return { outcome, before: tx };
      } finally {
        pending.current -= 1;
        mark(false);
        // A refetch started while another write is pending would put that row's old value back.
        if (pending.current === 0) {
          // A category or type change moves totals and the Leftover; a refused or vanished row reads the month again.
          void client.invalidateQueries({ queryKey: ["finance", "transactions"] });
          void client.invalidateQueries({ queryKey: ["finance", "history"] });
          void client.invalidateQueries({ queryKey: ["finance", "commitments"] });
        }
      }
    },
    [client, month],
  );

  return {
    data: query.data,
    loading: query.isPending,
    failed: query.isError && !query.data,
    reload: () => void query.refetch(),
    // A notice about another month is dropped, not shown over this one.
    notice: notice?.month === month ? notice.kind : null,
    edit,
    busy,
  };
}
