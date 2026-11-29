import { Banner } from "@homeowner/bedrock";
import { WifiOff } from "lucide-react";
import { useRef } from "react";
import { useShell } from "../../../app/components/ShellContext";
import { TodayHero } from "../../dayplan/components/TodayHero";
import { TodaySection } from "../../dayplan/components/TodaySection";
import { useDayPlan } from "../../dayplan/hooks/useDayPlan";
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
import { greetingKey } from "../logic/greeting";
import { Meanwhile } from "./Meanwhile";

// A stable id: it names the plan section, and the e2e specs look for focus on it.
const HEADING_ID = "today-heading";

/**
 * Today: the title over the plan's date, with the Streak and mic as tools, the hero card (Energy, "N de M feitas", or the Energy question before the Check-in), then the Task lists. Before the Check-in the title greets the Resident and "Enquanto isso" says who has checked in; offline, a banner says which plan is shown and the actions wait. The header is always
 * there; the cards arrive in one swap, after the two reads have answered (see `todayLoaded`); before that they are a skeleton. The Check-in is
 * read here only because the empty list's reason comes from its Energy note: the Check-in itself is the hero card's and the Shell's dialog. Whatever changes the plan (an action, a saved Check-in, the start choice,
 * a join) writes or invalidates the query cache, so nothing here tracks a version or polls. The page header
 * is the tab's first heading, so focus lands on it when the tab opens, and it names the plan section.
 */
export function HomeDay() {
  const { t, locale } = useI18n();
  // The Shell owns the Check-in (and its dialog) and the Energy note; Today only reads them.
  const { checkIn, note, me, home } = useShell();
  const online = useOnline();
  const day = useDayPlan();
  const { state } = day;
  const plan = state.kind === "ready" ? state.plan : null;
  const heading = useRef<HTMLHeadingElement>(null);
  // Today's single header slot spins once, whichever of its two reads refreshes over what is on screen. The
  // Streak's refresh is the Shell's, not Today's.
  useReportFetching(day.refreshing || checkIn.refreshing);
  // One swap: until each of the two reads has answered (data or failure) Today shows a skeleton, which holds the
  // final layout's space from the first frame and shows after the page's 300ms. Then every section
  // arrives in the same render. The sections' own first-load skeletons therefore never draw on mount; they still
  // draw for a Retry after a failure.
  const loaded = useTodayLoaded({ checkIn: checkIn.state, dayPlan: state });
  const showSkeleton = useReportFirstLoad(!loaded);

  // The header is there from the first frame, so the Streak and mic are in their slots while the reads are
  // out, and nothing in it moves when they answer.
  // The plan's date is today in the Home's zone, never the device's.
  const timeZone = home.state.kind === "ready" ? home.state.home.timezone : null;
  // Before the Check-in the title greets the Resident, by the hour in the Home's zone, worked out on every render.
  const greeting =
    loaded && checkIn.state.kind === "ready" && !checkIn.state.checkIn.checkedIn && me.state.kind === "ready" && timeZone !== null
      ? t(greetingKey(new Date(), timeZone), { name: me.state.me.name })
      : null;
  const header = (
    <TabHeader
      id={HEADING_ID}
      headingRef={heading}
      title={greeting ?? t("nav.today")}
      subtitle={state.kind === "ready" ? formatDayTitle(state.plan.date, locale) : undefined}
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
        <TodayHero plan={plan} offline={!online} />
        {greeting !== null && <Meanwhile plan={plan} />}
        <TodaySection day={day} note={note} offline={!online} headingId={HEADING_ID} headingRef={heading} />
      </TabBody>
    </>
  );
}
