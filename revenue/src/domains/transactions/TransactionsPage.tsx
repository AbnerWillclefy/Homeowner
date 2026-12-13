import { Banner, Card, EmptyState, Skeleton } from "@homeowner/bedrock";
import { Receipt, SearchX } from "lucide-react";
import { useQueries } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { useI18n } from "../../shared/i18n/I18nProvider";
import { addMonths, monthLabel } from "../../shared/month/month";
import { useMonthParam } from "../../shared/month/useMonthParam";
import { PageHeader } from "../../shared/PageHeader";
import { useMediaQuery } from "../../shared/useMediaQuery";
import { getMonth, type Transaction, type TransactionEdit } from "./api";
import { EditSheet } from "./components/EditSheet";
import { UndoToast, type UndoChange } from "./components/UndoToast";
import { Toolbar } from "./components/Toolbar";
import { TotalsRow } from "./components/TotalsRow";
import { TransactionsList, TransactionsTable } from "./components/TransactionRows";
import { monthKey, useTransactions, type EditOutcome } from "./hooks/useTransactions";
import { applyEdit, undoFor } from "./logic/edit";
import { filterRows, type Filter, isFiltered, NO_FILTER } from "./logic/filter";
import { sourceCount, totalsOf } from "./logic/totals";
import { BODY_GRID } from "../../shared/grid";

// Duplicates --bp-desktop in Bedrock's tokens.css: matchMedia cannot read custom properties.
const DESKTOP = "(min-width: 1024px)";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The filter a link such as a card bill's carries: `?source=`, and `?from=` and `?to=` posted days. */
function filterFromUrl(params: URLSearchParams): Filter {
  const day = (name: string) => { const v = params.get(name); return v && DAY.test(v) ? v : null; };
  return { ...NO_FILTER, sourceId: params.get("source") || null, from: day("from"), to: day("to") };
}

export function TransactionsPage() {
  const { t, locale } = useI18n();
  const desktop = useMediaQuery(DESKTOP);
  const { month } = useMonthParam();
  const { data, loading, failed, reload, notice, edit, busy } = useTransactions(month);
  const [params] = useSearchParams();
  const [filter, setFilter] = useState(() => filterFromUrl(params));
  const [editingId, setEditingId] = useState<string | null>(null);
  const [toast, setToast] = useState<UndoChange | null>(null);
  const [refused, setRefused] = useState<{ id: string; outcome: EditOutcome } | null>(null);

  // A notice and the panel belong to the month they were made in.
  useEffect(() => {
    setEditingId(null);
    setToast(null);
    setRefused(null);
  }, [month]);

  const label = monthLabel(month, locale);
  const all = data?.transactions ?? [];
  // A posted-day range can hold rows that count in the next two months (a card bill's), so those are read too.
  const ranged = filter.from !== null || filter.to !== null;
  const spill = useQueries({ queries: [1, 2].map((n) => ({ queryKey: monthKey(addMonths(month, n)), queryFn: () => getMonth(addMonths(month, n)), enabled: ranged })) });
  const pool = ranged ? [...all, ...spill.flatMap((q) => q.data?.transactions ?? [])] : all;
  const spillPending = ranged && spill.some((q) => q.isPending);
  const spillFailed = ranged && spill.some((q) => q.isError);
  const rows = filterRows(pool, filter);
  const totals = totalsOf(all);
  const plural = (key: "tx.count" | "tx.sources", n: number) => t(n === 1 ? `${key}.one` : `${key}.other`, { n });
  const subtitle = data && all.length > 0 ? t("tx.subtitle", { month: label, count: plural("tx.count", all.length), sources: plural("tx.sources", sourceCount(all)) }) : label;
  // The panel shows the row as it is now, and closes when the row leaves the list.
  const editing = pool.find((r) => r.id === editingId) ?? null;
  const clear = () => setFilter(NO_FILTER);
  const List = desktop ? TransactionsTable : TransactionsList;
  const Wrap = desktop ? Card : "div";

  /** Sends a change, then offers Undo for it. Undo is a change too, so it is optimistic and busy-tracked, and offers nothing in turn. */
  async function change(tx: Transaction, body: TransactionEdit, undo = false): Promise<EditOutcome> {
    setRefused(null);
    const { outcome, before } = await edit(tx, body);
    if (outcome === "failed" || outcome === "note-too-long") setRefused({ id: tx.id, outcome });
    if (outcome === "gone") setEditingId((id) => (id === tx.id ? null : id));
    if (outcome === "ok" && !undo) setToast({ kind: "type" in body ? "type" : "spendingCategory" in body ? "category" : "note", before, after: applyEdit(before, body) });
    else if (undo && outcome === "ok") setToast(null);
    return outcome;
  }

  async function undoLast(last: UndoChange) {
    const row = pool.find((r) => r.id === last.after.id);
    if (!row || busy.has(row.id)) return;
    // A refused Undo keeps the notice, so it can be tried again.
    if ((await change(row, undoFor(last.before, last.after), true)) === "failed") setToast(last);
  }

  return (
    <section className="flex flex-col gap-6">
      <PageHeader title={t("nav.transactions")} subtitle={subtitle} month hideValues />

      {notice && <Banner tone="danger">{t("tx.edit.gone")}</Banner>}
      {/* While the panel is open the refusal shows inside it. */}
      {!editing && refused && <Banner tone="danger">{t(refused.outcome === "failed" ? "tx.edit.failed" : "tx.edit.noteTooLong")}</Banner>}

      <div className={BODY_GRID}>
        {desktop && data && all.length > 0 && (
          <TotalsRow totals={totals} reviewing={filter.uncategorised} onReview={() => setFilter({ ...filter, ...(filter.uncategorised ? { uncategorised: false } : { uncategorised: true, type: "all", category: "all" }) })} />
        )}
        <Wrap className="desktop:col-span-12 flex min-w-0 flex-col gap-4">
          {loading || spillPending ? (
            <div role="status" className="flex flex-col gap-4">
              <span className="sr-only">{t("tx.loading")}</span>
              {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-12 w-full" />)}
            </div>
          ) : failed || spillFailed || !data ? (
            <EmptyState icon={Receipt} kind="no-results" title={t("tx.error.title")} message={t("tx.error.message")} action={{ label: t("tx.error.retry"), onClick: () => { reload(); spill.forEach((q) => void q.refetch()); } }} />
          ) : all.length === 0 ? (
            <EmptyState icon={Receipt} title={t("tx.empty.title")} message={t("tx.empty.message")} />
          ) : (
            <>
              <Toolbar filter={filter} onChange={setFilter} desktop={desktop} uncategorised={totals.uncategorised} />
              {(desktop || isFiltered(filter)) && (
                <p className="body flex flex-wrap items-center justify-between gap-2 text-text-muted" role="status">
                  <span>{t("tx.result", { n: rows.length, total: pool.length })}</span>
                  {isFiltered(filter) && (
                    <button type="button" onClick={clear} className="touch-target body-strong cursor-pointer rounded-sm text-brand outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
                      {t("tx.clearAll")}
                    </button>
                  )}
                </p>
              )}
              {rows.length === 0 ? (
                <EmptyState icon={SearchX} kind="no-results" title={t("tx.noResults.title")} message={t("tx.noResults.message")} action={{ label: t("tx.noResults.clear"), onClick: clear }} />
              ) : (
                <List rows={rows} caption={t("tx.caption", { month: label })} onEdit={(tx) => setEditingId(tx.id)} />
              )}
            </>
          )}
        </Wrap>
      </div>

      {editing && <EditSheet key={editing.id} tx={editing} busy={busy.has(editing.id)} refused={refused?.id === editing.id ? refused.outcome : null} onChange={(body) => change(editing, body)} onClose={() => setEditingId(null)} toast={<UndoToast change={toast} open onClose={() => setToast(null)} onUndo={(last) => void undoLast(last)} />} />}
      <UndoToast change={toast} open={editing === null} lifted onClose={() => setToast(null)} onUndo={(last) => void undoLast(last)} />
    </section>
  );
}
