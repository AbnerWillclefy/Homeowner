import { Banner, EmptyState } from "@homeowner/bedrock";
import { Library, ListChecks, WifiOff } from "lucide-react";
import { useRef } from "react";
import { useNavigate } from "react-router";
import { useShell } from "../../../app/components/ShellContext";
import { TodayHero } from "../../dayplan/components/TodayHero";
import { InsightCard } from "../../insight/components/InsightCard";
import { useCurrentInsight } from "../../insight/hooks/useCurrentInsight";
import { MINE_HEADING_ID, TodaySection } from "../../dayplan/components/TodaySection";
import { useReadAfterReload } from "../../dayplan/hooks/useReadAfterReload";
import { useDayPlan } from "../../dayplan/hooks/useDayPlan";
import { hasNoTask } from "../../dayplan/logic/hasNoTask";
import { useNoChores } from "../../chores/hooks/useNoChores";
import { CHORES_CATALOG_PATH } from "../../../app/logic/routes";
import { useI18n } from "../../../shared/i18n";
import { useOnline } from "../../../shared/useOnline";
import { TabBody } from "../../../app/components/TabBody";
import { TabHeader } from "../../../app/components/TabHeader";
import { TodayTools } from "../../../app/components/TodayTools";
import { useReportFetching, useReportFirstLoad } from "../../../shared/ui/PageLoading";
import { ReservedSkeleton } from "../../../shared/ui/ReservedSkeleton";
import { useTodayLoaded } from "../hooks/useTodayLoaded";
import { DayPlanSkeleton, HeroSkeleton } from "../../dayplan/components/DayPlanSkeleton";
import { formatDayTitle, readAtTime } from "../../dayplan/logic/format";

// A stable id: it names the plan section, and the e2e specs look for focus on it.
const HEADING_ID = "today-heading";

/**
 * Today: the title over the plan's date, with the tier chip and mic as tools, the hero card ("N de M feitas", or what the
 * day is when it has no Tasks), the week's insight card when there is one, then the Task lists. Nothing here asks the Resident anything: the plan is only
 * refused, taken or completed. Offline, a banner says which plan is shown and the actions wait. The header is always
 * there; the cards arrive in one swap, after the Day Plan and the insight have answered (see `todayLoaded`; a failed insight read shows no card and no alert: the card is optional, as the TodayInsight artboard says); before that they are a
 * skeleton. A Home with no Chores gets one empty state that leads to the Catalog, in place of the hero and the Task lists:
 * the plan is made from Chores, so an empty day there is no day off. The Chores are read only when the plan has no Task
 * at all. The first skeleton waits for them; a later read keeps what is on screen. Whatever changes the plan (an action, the start choice, a join) writes or invalidates the query cache,
 * so nothing here tracks a version or polls; only after a reload with a write still on its way is the plan read again (`useReadAfterReload`). The page header is the tab's first heading, so focus lands on it when
 * the tab opens, and it names the plan section.
 */
export function HomeDay() {
  const { t, locale } = useI18n();
  const { home } = useShell();
  const timeZone = home.state.kind === "ready" ? home.state.home.timezone : null;
  const day = useDayPlan(timeZone);
  useReadAfterReload();
  const online = useOnline();
  const { state } = day;
  const plan = state.kind === "ready" ? state.plan : null;
  const heading = useRef<HTMLHeadingElement>(null);
  // Today's single header slot spins when the plan refreshes over what is on screen.
  useReportFetching(day.refreshing);
  // One swap: until the Day Plan, the insight and the Chores (when asked for) have answered (data or failure) Today shows a skeleton, which holds the final
  // layout's space from the first frame and shows after the page's 300ms. Then every section arrives in the same
  // render. The section's own first-load skeleton therefore never draws on mount; it still draws for a Retry after a failure.
  const insight = useCurrentInsight();
  // Null while the Chores are read, which only a plan with no Task asks for.
  const noChores = useNoChores(plan !== null && hasNoTask(plan));
  const loaded = useTodayLoaded({ dayPlan: state, insight, chores: { kind: noChores === null ? "loading" : "ready" } });
  const showSkeleton = useReportFirstLoad(!loaded);
  const navigate = useNavigate();

  // The header is there from the first frame, so the tier chip and mic are in their slots while the read is
  // out, and nothing in it moves when it answers.
  // The plan's date is today in the Home's zone, never the device's.
  // After a dismiss the card is gone and the Resident's place with it: focus goes to "Suas tarefas", or the page title when that has no Tasks.
  const focusTasks = () => {
    const target = document.getElementById(MINE_HEADING_ID) ?? heading.current;
    if (target) {
      target.tabIndex = -1;
      target.focus({ preventScroll: true });
    }
  };
  const header = (
    <TabHeader
      id={HEADING_ID}
      headingRef={heading}
      title={t("nav.today")}
      subtitle={state.kind === "ready" ? formatDayTitle(state.plan.date, locale) : undefined}
      wrapSubtitle
      tools={<TodayTools />}
    />
  );

  if (!loaded) {
    return (
      <>
        {header}
        <TabBody>
          <ReservedSkeleton show={showSkeleton}>
            <HeroSkeleton />
            <DayPlanSkeleton />
          </ReservedSkeleton>
        </TabBody>
      </>
    );
  }

  return (
    <>
      {header}
      <TabBody>
        {!online && state.kind === "ready" && (
          <Banner tone="warning" icon={WifiOff}>
            {t("today.offline.banner", { time: readAtTime(day.updatedAt, locale, timeZone ?? undefined) })}
          </Banner>
        )}
        {!noChores && <TodayHero plan={plan} />}
        {insight.kind === "ready" && insight.data && <InsightCard insight={insight.data} onDismissed={focusTasks} />}
        {noChores ? (
          <EmptyState
            icon={ListChecks}
            title={t("today.noChores.title")}
            message={t("today.noChores.message")}
            action={{ label: t("chores.empty.suggest"), icon: Library, onClick: () => void navigate(CHORES_CATALOG_PATH) }}
          />
        ) : (
          <TodaySection day={day} offline={!online} headingId={HEADING_ID} headingRef={heading} />
        )}
      </TabBody>
    </>
  );
}
