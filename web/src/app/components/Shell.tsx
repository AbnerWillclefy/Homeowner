import { useCallback, useEffect, useRef } from "react";
import { BottomBar } from "@homeowner/bedrock";
import { useQueryClient } from "@tanstack/react-query";
import { Outlet, useLocation, useNavigate } from "react-router";
import { homeJoined } from "../../domains/home/api/queries";
import { useNoChores } from "../../domains/chores/hooks/useNoChores";
import { useHome } from "../../domains/home/hooks/useHome";
import { useMe } from "../../domains/profile/hooks/useMe";
import { useResidents } from "../../domains/residents/hooks/useResidents";
import { RankUpHost } from "../../domains/ranks/components/RankUpHost";
import { useRank } from "../../domains/ranks/hooks/useRank";
import { useI18n } from "../../shared/i18n";
import { useToast } from "../../shared/ui/useToast";
import { VisitedEntries } from "../../shared/navigation/GoUp";
import { useInvite } from "../../domains/invite/components/PendingInviteProvider";
import type { JoinOutcome } from "../../domains/invite/hooks/useJoinInvite";
import { StartChoice } from "../../domains/startchoice/components/StartChoice";
import { settleStartChoice } from "../../domains/startchoice/logic/pendingStartChoice";
import { lazyNamed } from "../lazyWithReload";
import { LazyDialog } from "./LazyPage";
import { dialogToShow } from "../logic/dialogToShow";
import { PageFrame } from "./PageFrame";
import { RatingPage } from "./RatingPage";
import { useSession } from "./SessionProvider";
import { ShellContext } from "./ShellContext";
import { isCurrent, NAV_ITEMS } from "../logic/navItems";
import { homeView } from "../../domains/home/logic/homeView";
import { hasTabBar, isHomeGated, TODAY_PATH } from "../logic/routes";
import { useFocusOnNavigate } from "../hooks/useFocusOnNavigate";

// The join dialog loads on demand: most launches never show it.
const JoinInvite = lazyNamed(() => import("../../domains/invite/components/JoinInvite"), "JoinInvite");

/**
 * The app once onboarding is done: the current tab, the bottom bar, and the dialogs over Today. Right after a join
 * the rating page takes the place of the tab and the bar. The Home loads
 * here, not above the welcome routes, so it is fresh when the walk ends and never a stale "no Home".
 */
export function Shell() {
  const { t } = useI18n();
  const home = useHome();
  const residents = useResidents(home.state.kind === "ready");
  const me = useMe();
  const hasHome = home.state.kind === "ready";
  const rank = useRank(hasHome);
  const queryClient = useQueryClient();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const invite = useInvite();
  const session = useSession();

  const toast = useToast();

  // The one owner of "a join ended": a join is recorded in the session, then the Shell refreshes what it shows.
  const finishJoin = useCallback(
    (outcome: JoinOutcome) => {
      // Already in that Home: said once, in a Toast, and never kept as state.
      if (outcome === "already-here") {
        invite.clear();
        toast.show({ messageKey: "invite.alreadyHere", tone: "success" });
      } else session.recordJoin();
      // What the Shell cached behind the dialog (the Home and everything under it) is out of date, and the
      // children may belong to another Home: they are reset, not only marked stale, and read again.
      void homeJoined(queryClient);
    },
    [session, queryClient, invite, toast],
  );

  const noHome = homeView(home.state, invite.token !== null) === "create";
  const content = useRef<HTMLDivElement>(null);
  useFocusOnNavigate(content, pathname, t("app.name"));

  // The pending start choice is about one Home, for one day.
  const startChoice = settleStartChoice(session.startChoice, home.state.kind === "ready" ? home.state.home.id : null);
  const choosing = startChoice !== null;
  const { setStartChoice } = session;
  useEffect(() => {
    if (startChoice !== session.startChoice) setStartChoice(startChoice);
  }, [startChoice, session.startChoice, setStartChoice]);

  const noChores = useNoChores(choosing && pathname === TODAY_PATH);
  // Dialogs wait on the other tabs; a pending Invite sends every path to Today anyway (see resolveRoute). The rating
  // after a join is a page, not a dialog, so dialogToShow has no word for it.
  const dialog = dialogToShow({
    onToday: pathname === TODAY_PATH,
    inviteToken: invite.token,
    after: session.after,
    choosing,
    noChores,
  });

  return (
    <VisitedEntries>
      <ShellContext.Provider value={{ home, residents, me, rank }}>
        {session.after === "rating" ? (
          <RatingPage />
        ) : (
          <div className="flex min-h-dvh flex-col">
            <PageFrame className="flex-1" top={null}>
              <div ref={content}>
                <Outlet />
              </div>
            </PageFrame>
            {/* Editar nome and the Catalog are sub-pages that draw no tab bar (their artboards), nor is the no-Home screen (NoHome.dc.html): its "Eu" is the way to Me. */}
            {hasTabBar(pathname) && !(noHome && isHomeGated(pathname)) && (
              <div className="sticky bottom-0 z-(--z-sticky) mx-auto w-full max-w-[32rem]">
                <BottomBar
                  label={t("nav.label")}
                  items={NAV_ITEMS.map(({ path, labelKey, icon }) => ({
                    href: path,
                    label: t(labelKey),
                    icon,
                    current: isCurrent(path, pathname),
                  }))}
                  // A tap on the current tab replaces the entry, so Back does not land on the same page twice.
                  onNavigate={(href) => void navigate(href, { replace: href === pathname })}
                />
              </div>
            )}
          </div>
        )}
        {dialog === "join" && invite.token !== null && (
          <LazyDialog>
            <JoinInvite key={invite.token} token={invite.token} onDismiss={invite.clear} onFinished={finishJoin} />
          </LazyDialog>
        )}
        <RankUpHost rank={rank.rank} onToday={pathname === TODAY_PATH && session.after !== "rating" && dialog === null} />
        {dialog === "start-choice" && <StartChoice onDecided={session.decide} />}
      </ShellContext.Provider>
    </VisitedEntries>
  );
}
