import { List, SectionHeading } from "@homeowner/bedrock";
import { useState } from "react";
import { ChoresRow } from "../../../domains/chores/components/ChoresRow";
import type { Home } from "../../../domains/home/api/api";
import { HomeGate } from "../../../domains/home/components/HomeGate";
import { HomeSettingsRow } from "../../../domains/home/components/HomeSettingsRow";
import { HomeSkeleton } from "../../../domains/home/components/HomeSkeleton";
import { LeaveHome } from "../../../domains/home/components/LeaveHome";
import { formatAllocationTime } from "../../../domains/home/logic/allocationTimes";
import { cityOfZone } from "../../../domains/home/logic/timezones";
import { InviteShare } from "../../../domains/invite/components/InviteShare";
import { HistoryRow } from "../../../domains/residents/components/HistoryRow";
import { ResidentsCard } from "../../../domains/residents/components/ResidentsCard";
import { useI18n } from "../../../shared/i18n";
import { PageLoading } from "../../../shared/ui/PageLoading";
import { TabBody } from "../TabBody";
import { TabHeader } from "../TabHeader";
import { useFocusPageHeading } from "../../hooks/useFocusPageHeading";
import { useSession } from "../SessionProvider";
import { useShell } from "../ShellContext";

/** Home: its name and plan time, its Residents with the Invite, the Home's settings and Chores as Rows, and Leave last. */
export function HomePage() {
  const { recovered, setRecovered, setLeftHome } = useSession();
  const { home, residents } = useShell();
  const { t, locale } = useI18n();
  // A write was refused because the Home on screen is not the caller's any more. The screen is drawn anew, so focus,
  // whose opener is gone with it, goes to the heading once another Home, or none, is on screen.
  const [movedFrom, setMovedFrom] = useState<string | null>(null);
  const shownHome = home.state.kind === "ready" ? home.state.home.id : home.state.kind === "none" ? "" : null;
  useFocusPageHeading(movedFrom !== null && shownHome !== null && shownHome !== movedFrom);
  const showRealHome = (from: string) => {
    setMovedFrom(from);
    setRecovered("no");
    void home.readMovedHome();
  };
  return (
    <PageLoading message={t("home.loading")}>
      <HomeGate skeleton={<HomeSkeleton />}>
        {(current: Home) => (
          <>
            <TabHeader
              // A Home made before names has "": the stand-in is the catalog's.
              title={current.name || t("home.settings.heading")}
              subtitle={t("home.subtitle", { time: formatAllocationTime(current.allocationTime, locale), city: cityOfZone(current.timezone) })}
            />
            <TabBody>
              {recovered !== "no" && (
                <p role="status" className="my-0">
                  {t("home.create.recovered")}
                </p>
              )}
              <ResidentsCard>
                <InviteShare home={current} />
              </ResidentsCard>
              <section aria-labelledby="home-group-heading" className="mt-0 flex flex-col gap-2">
                <SectionHeading variant="label" id="home-group-heading" title={t("home.group.home")} />
                <List>
                  <HomeSettingsRow
                    key={current.id}
                    home={current}
                    onMoved={() => showRealHome(current.id)}
                    onShow={(shown: Home) => {
                      setRecovered("no");
                      void home.setHome(shown);
                    }}
                  />
                  <ChoresRow />
                  <HistoryRow timeZone={current.timezone} />
                </List>
              </section>
              <LeaveHome
                homeId={current.id}
                onMoved={() => showRealHome(current.id)}
                housemates={residents.state.kind === "ready" ? residents.state.residents.filter((resident) => !resident.you) : null}
                onLeft={() => {
                  setRecovered("no");
                  setLeftHome({ name: current.name });
                  void home.clearHome();
                }}
              />
            </TabBody>
          </>
        )}
      </HomeGate>
    </PageLoading>
  );
}
