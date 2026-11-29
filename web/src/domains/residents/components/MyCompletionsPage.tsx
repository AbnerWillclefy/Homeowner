import { EmptyState, PageHeader } from "@homeowner/bedrock";
import { History } from "lucide-react";
import { useI18n } from "../../../shared/i18n";
import { Button } from "../../../shared/ui/Button";
import { useReportFetching, useReportFirstLoad } from "../../../shared/ui/PageLoading";
import { useMyCompletions } from "../hooks/useMyCompletions";
import { ChangeTimeAction } from "./ChangeTimeAction";
import { CompletionDays } from "./CompletionDays";
import { CompletionDaysSkeleton } from "./ResidentPageSkeleton";

/**
 * Minhas conclusões: what the caller completed in the last 30 days, by day, newest first, the same rows as the
 * Resident page plus a "Change time" clock on each. The header is there in every state: while the id or the history
 * loads the days are a skeleton (space taken at once, `invisible` until the page says the wait passed 300ms), and a
 * failure is an inline message with Retry. An empty history is an `EmptyState`, but only once the history really
 * answered; a failed Residents list is a failure, not "no Completions". The back link is the route's, outside this component.
 */
export function MyCompletionsPage({ timeZone }: { timeZone: string }) {
  const { t } = useI18n();
  const { state, refreshing, retry } = useMyCompletions();
  const showSkeleton = useReportFirstLoad(state.kind === "loading");
  useReportFetching(refreshing);
  const count = state.kind === "ready" ? state.detail.doneLast30Days : null;

  return (
    <>
      <div className="pb-2">
        <PageHeader
          title={t("me.completions.heading")}
          subtitle={count === null ? undefined : count === 0 ? t("me.completions.none") : t("me.completions.count", { count })}
        />
      </div>
      <div className="flex flex-col gap-4 pt-2 pb-6">
        {state.kind === "loading" && (
          <div aria-hidden="true" data-testid="my-completions-skeleton" className={showSkeleton ? "" : "invisible"}>
            <CompletionDaysSkeleton />
          </div>
        )}
        {state.kind === "failed" && (
          <div className="flex flex-col items-start gap-3">
            <p role="alert" className="my-0 text-danger">
              {t("me.completions.error")}
            </p>
            <Button variant="secondary" onClick={retry}>
              {t("home.retry")}
            </Button>
          </div>
        )}
        {state.kind === "ready" && (
          <CompletionDays
            days={state.detail.days}
            today={state.detail.date}
            timeZone={timeZone}
            headingLevel="h2"
            empty={<EmptyState kind="done" icon={History} title={t("me.completions.none")} message={t("me.completions.empty")} />}
            action={(completion) => <ChangeTimeAction compact completion={completion} today={state.detail.date} timeZone={timeZone} />}
          />
        )}
      </div>
    </>
  );
}
