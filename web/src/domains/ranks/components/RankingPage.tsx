import { Banner, Button, Card, List, Skeleton } from "@homeowner/bedrock";
import { RefreshCw } from "lucide-react";
import { useId } from "react";
import { Link } from "react-router";
import { useShell } from "../../../app/components/ShellContext";
import { useFocusFromState } from "../../../app/hooks/useFocusFromState";
import { ME_RANKING_ROW_ID, RANKING_NICKNAME_LINK_ID } from "../../../app/logic/meRows";
import { ME_PATH, NICKNAME_PATH } from "../../../app/logic/routes";
import { useI18n } from "../../../shared/i18n";
import { BackLink } from "../../../shared/ui/BackLink";
import { PageFetchingSlot, PageLoading, useReportFetching, useReportFirstLoad } from "../../../shared/ui/PageLoading";
import { useOnline } from "../../../shared/useOnline";
import { MeLoadFailed } from "../../profile/components/MeLoadFailed";
import { useMe } from "../../profile/hooks/useMe";
import { useRanking } from "../hooks/useRanking";
import { timeText } from "../logic/rankingText";
import { RankingList } from "./RankingList";
import { StandingCard } from "./StandingCard";

/**
 * The global ranking, under Me: the Resident's own place, the top 50 with the own row highlighted (or shown apart
 * when outside it), and one way to the nickname form. Not opted in (`GET /me` has no nickname) it shows the invitation
 * instead of the place. Each block waits only for what it needs: a failed ranking read shows its own alert and Retry
 * and leaves the invitation and the header alone. Every state keeps the page's one `h1`.
 */
export function RankingPage() {
  const { t } = useI18n();
  return (
    <PageLoading message={t("ranking.loading")}>
      <RankingBody />
    </PageLoading>
  );
}

function RankingBody() {
  const { t, locale } = useI18n();
  const { rank } = useShell();
  // Read from the cache here, not from the Shell's copy: the form writes the nickname and navigates in one go, and the
  // Shell has not re-rendered yet when this page first renders, so its copy would show the old state for a frame.
  const me = useMe();
  const ranking = useRanking();
  const online = useOnline();
  useFocusFromState();
  const loading = ranking.state.kind === "loading";
  const showSkeleton = useReportFirstLoad(loading);
  useReportFetching(ranking.refreshing);
  const nickname = me.state.kind === "ready" ? me.state.me.nickname : null;
  const joined = nickname !== null;

  return (
    <div className="flex flex-col gap-4 pb-6">
      <div className="relative">
        <BackLink to={ME_PATH} label={t("me.edit.back")} focusId={ME_RANKING_ROW_ID} />
        <h1 className="page-title my-0 pt-2">{t("ranking.title")}</h1>
        <span className="absolute end-0 top-0">
          <PageFetchingSlot />
        </span>
      </div>
      {!online && ranking.state.kind === "ready" && <Banner tone="warning">{t("ranking.offline", { time: timeText(locale, ranking.updatedAt) })}</Banner>}
      {me.state.kind === "failed" && <MeLoadFailed className="items-start" />}
      {ranking.state.kind === "ready" && ranking.state.data.me !== null && joined && <StandingCard me={ranking.state.data.me} rank={rank.rank} />}
      {me.state.kind === "ready" && !joined && <Invitation />}
      {showSkeleton && (
        <List aria-hidden="true" data-skeleton="ranking">
          {[0, 1, 2, 3, 4].map((n) => (
            <SkeletonRow key={n} />
          ))}
        </List>
      )}
      {ranking.state.kind === "failed" && (
        <>
          <Banner tone="danger">{t("ranking.error")}</Banner>
          <Button variant="secondary" size="lg" icon={RefreshCw} className="w-full" onClick={ranking.retry}>
            {t("ranking.retry")}
          </Button>
        </>
      )}
      {ranking.state.kind === "ready" && <RankingList ranking={ranking.state.data} />}
      {ranking.state.kind === "ready" && joined && (
        <Button asChild variant="ghost" size="lg" className="w-full">
          <Link id={RANKING_NICKNAME_LINK_ID} to={NICKNAME_PATH}>
            {t("ranking.manage")}
          </Link>
        </Button>
      )}
    </div>
  );
}

/** What a Resident who has not joined sees first: a plain invitation, with nothing to decide on this screen. */
function Invitation() {
  const { t } = useI18n();
  const titleId = useId();
  return (
    <Card role="region" aria-labelledby={titleId}>
      <div className="flex flex-col gap-2">
        <h2 id={titleId} className="section-title m-0">{t("ranking.invite.title")}</h2>
        <p className="body m-0 text-text-muted">{t("ranking.invite.text")}</p>
      </div>
      <Button asChild size="lg" className="w-full">
        <Link id={RANKING_NICKNAME_LINK_ID} to={NICKNAME_PATH}>
          {t("ranking.invite.action")}
        </Link>
      </Button>
    </Card>
  );
}

/** A row's shape while the ranking loads, at a real row's height. */
function SkeletonRow() {
  return (
    <li data-slot="row" aria-hidden="true" className="my-0 flex min-h-16 items-center gap-4 px-4 py-2">
      <Skeleton className="h-5 w-8 shrink-0" />
      <span className="flex min-w-0 flex-1 flex-col gap-2">
        <Skeleton className="h-3 w-3/5" />
        <Skeleton className="h-2.5 w-3/10" />
      </span>
      <Skeleton className="h-3 w-12 shrink-0" />
    </li>
  );
}
