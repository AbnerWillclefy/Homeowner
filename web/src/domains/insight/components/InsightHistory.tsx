import { Button, Card, EmptyState, List, Row, Skeleton } from "@homeowner/bedrock";
import { ChevronRight, CircleAlert, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ME_INSIGHTS_ROW_ID } from "../../../app/logic/meRows";
import { ME_PATH } from "../../../app/logic/routes";
import { useI18n } from "../../../shared/i18n";
import { BackLink } from "../../../shared/ui/BackLink";
import { PageFetchingSlot, PageLoading, useReportFetching, useReportFirstLoad } from "../../../shared/ui/PageLoading";
import { RowTile } from "../../../shared/ui/RowTile";
import type { InsightEntry } from "../api/api";
import { useInsightHistory } from "../hooks/useInsightHistory";
import { firstLine, weekRange } from "../logic/weeks";
import { InsightSheet } from "./InsightSheet";

/**
 * The page under Me with every weekly insight, newest first, a dismissed one included. A row's caption is the first
 * line of its summary and truncates like every row; the row opens the week in full in a Sheet. The next page loads as
 * the end of the list is reached. Each state keeps the page's one `h1`; a failed read shows its alert and Retry only.
 */
export function InsightHistory() {
  const { t } = useI18n();
  return (
    <PageLoading message={t("insight.loading")}>
      <InsightHistoryBody />
    </PageLoading>
  );
}

function InsightHistoryBody() {
  const { t, locale } = useI18n();
  const history = useInsightHistory();
  const showSkeleton = useReportFirstLoad(history.loading);
  useReportFetching(history.refreshing);
  const [selected, setSelected] = useState<InsightEntry | null>(null);
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLElement | null>(null);

  // The sentinel after the list asks for the next page as it scrolls into view.
  const { hasNext, fetchingNext, moreFailed, fetchNext } = history;
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = sentinel.current;
    if (!node || !hasNext || fetchingNext || moreFailed) return;
    const observer = new IntersectionObserver((seen) => seen.some((e) => e.isIntersecting) && fetchNext());
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasNext, fetchingNext, moreFailed, fetchNext, history.entries.length]);

  return (
    <div className="flex flex-col gap-4 pb-6">
      <div className="relative">
        <BackLink to={ME_PATH} label={t("me.edit.back")} focusId={ME_INSIGHTS_ROW_ID} />
        <h1 className="page-title my-0 pt-2">{t("me.insights.title")}</h1>
        <span className="absolute end-0 top-0">
          <PageFetchingSlot />
        </span>
      </div>
      {showSkeleton && (
        <List aria-hidden="true" data-skeleton="insights">
          {[0, 1, 2, 3, 4].map((n) => (
            <SkeletonRow key={n} />
          ))}
        </List>
      )}
      {history.failed && <LoadFailed onRetry={history.retry} />}
      {!history.loading && !history.failed && history.entries.length === 0 && (
        <div className="pt-2">
          <EmptyState compact icon={Sparkles} title={t("insight.empty.title")} message={t("insight.empty.text")} />
        </div>
      )}
      {history.entries.length > 0 && (
        <List>
          {history.entries.map((entry) => (
            <Row
              key={entry.weekStart}
              asChild
              className="my-0"
              leading={<RowTile icon={Sparkles} />}
              title={weekRange(t, locale, entry.weekStart, entry.weekEnd)}
              caption={firstLine(entry.summary[locale])}
              trailing={<ChevronRight size={20} aria-hidden="true" className="text-text-muted" />}
            >
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={(event) => {
                  opener.current = event.currentTarget;
                  setSelected(entry);
                  setOpen(true);
                }}
              />
            </Row>
          ))}
          {fetchingNext && <SkeletonRow />}
        </List>
      )}
      {fetchingNext && <p role="status" className="sr-only">{t("insight.loadingMore")}</p>}
      {moreFailed && <LoadFailed onRetry={fetchNext} />}
      <div ref={sentinel} />
      {selected && <InsightSheet entry={selected} open={open} onOpenChange={setOpen} returnFocusRef={opener} />}
    </div>
  );
}

/** A row's shape while the weeks load, at a real Row's height; `data-slot="row"` because the design measures it as a row. */
function SkeletonRow() {
  return (
    <li data-slot="row" aria-hidden="true" className="my-0 flex min-h-16 items-center gap-4 px-4 py-2">
      <Skeleton className="size-10 shrink-0 rounded-md" />
      <span className="flex min-w-0 flex-1 flex-col gap-2">
        <Skeleton className="h-3 w-1/2" />
        <Skeleton className="h-2.5 w-4/5" />
      </span>
    </li>
  );
}

/** The alert with Retry, for the first page or for a later one: the weeks already loaded stay on screen. */
function LoadFailed({ onRetry }: { onRetry(): void }) {
  const { t } = useI18n();
  return (
    <Card variant="compact">
      <div className="flex items-start gap-4">
        <CircleAlert className="mt-1 size-4 shrink-0 text-danger" aria-hidden="true" />
        <div role="alert" className="flex min-w-0 flex-col gap-1">
          <p className="my-0 text-base/6 font-semibold">{t("insight.error.title")}</p>
          <p className="my-0 text-sm/5 text-text-muted">{t("insight.error.text")}</p>
        </div>
      </div>
      <Button variant="secondary" size="sm" onClick={onRetry} className="self-start">
        {t("insight.retry")}
      </Button>
    </Card>
  );
}
