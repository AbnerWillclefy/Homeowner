import { useId } from "react";
import { Navigate } from "react-router";
import { ME_PATH } from "../../../app/logic/routes";
import { useI18n } from "../../../shared/i18n";
import { Button } from "../../../shared/ui/Button";
import { SectionHeading } from "@homeowner/bedrock";
import { useReportFetching, useReportFirstLoad } from "../../../shared/ui/PageLoading";
import { useResident } from "../hooks/useResident";
import { CompletionDays } from "./CompletionDays";
import { ResidentHeader } from "./ResidentHeader";
import { ResidentPageSkeleton } from "./ResidentPageSkeleton";

/**
 * A housemate's page: their name, photo and when they joined, current Streak, the Tasks done in the last 7 days and their
 * Completions by day (the last 30), newest day first, with no actions, and a note that the rest of their data is private. Your own id goes to Me. Not found is a calm message, not
 * a redirect, so a stale link cannot loop; a failed load is an inline message with Retry. The back link is the
 * route's, outside this component, so it is there in every state.
 */
export function ResidentPage({ id, timeZone }: { id: string; timeZone: string }) {
  const { t } = useI18n();
  const headingId = useId();
  const { state, refreshing, retry } = useResident(id);
  const showSkeleton = useReportFirstLoad(state.kind === "loading");
  // A refetch over a page already on screen shows the indicator in the header, never the skeleton.
  useReportFetching(refreshing);

  switch (state.kind) {
    case "loading":
      return <ResidentPageSkeleton className={showSkeleton ? "" : "invisible"} />;
    case "not-found":
      return (
        <>
          <h1 className="sr-only">{t("resident.heading")}</h1>
          <p className="my-0">{t("resident.notFound")}</p>
        </>
      );
    case "failed":
      return (
        <div className="flex flex-col items-start gap-3">
          <h1 className="sr-only">{t("resident.heading")}</h1>
          <p role="alert" className="my-0 text-danger">
            {t(state.reason === "offline" ? "resident.offline" : "resident.error")}
          </p>
          <Button variant="secondary" onClick={retry}>
            {t("home.retry")}
          </Button>
        </div>
      );
    case "ready":
      if (state.resident.you) return <Navigate to={ME_PATH} replace />;
      return (
        <div className="flex flex-col gap-4">
          <ResidentHeader resident={state.resident} />
          <section aria-labelledby={headingId} className="mt-0 flex flex-col gap-4">
            <SectionHeading variant="title" id={headingId} title={t("resident.recent.heading")} />
            <CompletionDays days={state.resident.days} today={state.resident.date} timeZone={timeZone} empty={<p className="my-0 text-text-muted">{t("resident.empty")}</p>} headingLevel="h3" />
          </section>
          <p className="caption my-0 text-text-muted">{t("resident.private")}</p>
        </div>
      );
  }
}
