import { CircleCheck, Clock } from "lucide-react";
import { useEffect, useRef, useState, type RefObject } from "react";
import { Link } from "react-router";
import { useShell } from "../../../app/components/ShellContext";
import type { DayPlan, PlanTask } from "../api/api";
import { actionsFor, pendingAction, type Acting, type SwapAction, type TaskAction } from "../logic/actions";
import { ME_PATH } from "../../../app/logic/routes";
import type { EnergyNote } from "../../checkin/logic/state";
import type { NoTasksReason } from "../../checkin/logic/state";
import { formatAllocationTime } from "../../home/logic/allocationTimes";
import { Button, EmptyState, SectionHeading } from "@homeowner/bedrock";
import { useI18n, type MessageKey } from "../../../shared/i18n";
import { Button as RetryButton } from "../../../shared/ui/Button";
import { LOAD_FAILURE_KEY } from "../logic/failureMessages";
import { dayView } from "../logic/dayView";
import { otherRows } from "../logic/others";
import { DoneToday } from "./DoneToday";
import { OthersList } from "./OthersList";
import { PoolList } from "./PoolList";
import { useReportFirstLoad } from "../../../shared/ui/PageLoading";
import { DayPlanSkeleton } from "./DayPlanSkeleton";
import { proposedCount, showAcceptAll } from "../logic/summaryCounts";
import { canOfferFor, requestableTasks } from "../logic/swaps";
import { OfferGroup } from "./SwapOffers";
import { SwapSheet } from "./SwapSheet";
import { TaskCard } from "./TaskCard";
import type { ActionNotice, useDayPlan } from "../hooks/useDayPlan";

const LIST = "m-0 flex list-none flex-col gap-3 p-0";

type Day = ReturnType<typeof useDayPlan>;
/** Your own Task being offered; `opener` is the card's open button, where focus returns when the Sheet closes. */
type SwapOffering = { task: PlanTask; opener: HTMLElement | null };

/**
 * Today's Day Plan: your Tasks, other Residents' Tasks and the pool that remains, and what you did today. A Day
 * Plan is a proposal: you accept, refuse, take or complete Tasks, and the plan only changes from the server's
 * answer. Rendered inside the Home section, so it only exists while the signed-in User has a Home. The owner
 * loads the plan; `note` is the Shell's Energy note, which only decides why an empty list is empty, and is
 * null while the Check-in is not known.
 */
export function TodaySection({
  day,
  note,
  offline,
  headingId,
  headingRef,
}: {
  day: Day;
  note: EnergyNote | null;
  /** The browser has no connection, so every action is disabled. */
  offline: boolean;
  /** The id of the page's header title, which names this section. */
  headingId: string;
  /** The header title's element: where focus returns after the plan changed. */
  headingRef: RefObject<HTMLHeadingElement | null>;
}) {
  const { t } = useI18n();
  const { state, reload, run, acceptAll, answerSwap, offerSwap, acting, notice, changed } = day;
  // The page's one status announces the wait; the skeleton shows after 300ms and only for a first load.
  const showSkeleton = useReportFirstLoad(state.kind === "loading");
  const section = useRef<HTMLElement>(null);
  const heading = headingRef;
  // The Task a Swap is being offered for, known at the tap. One Sheet for the whole plan, mounted only after a tap
  // on "Oferecer troca" in a Task's Sheet.
  const [offer, setOffer] = useState<SwapOffering | null>(null);

  // A Task that leaves its list takes its button with it, so focus would fall to <body>. Bring it back to the
  // section's heading, unless focus is still on something inside the section. `preventScroll`: the heading is at
  // the top of the section, and a plain focus() would scroll the page up to it.
  // It waits for the Swap Sheet to be gone (its focus trap owns focus while open): closing it re-runs this
  // effect, after the Sheet has unmounted. Where the card is still there, the Sheet's own return of focus
  // to its open button runs after this and wins.
  useEffect(() => {
    if (changed === 0 || offer !== null) return;
    const active = document.activeElement;
    if (!(active instanceof HTMLElement) || active === section.current || !section.current?.contains(active)) {
      heading.current?.focus({ preventScroll: true });
    }
  }, [changed, offer]);

  return (
    <section ref={section} aria-labelledby={headingId} className="mt-0">
      <Notice notice={notice} />

      {showSkeleton && <DayPlanSkeleton />}
      {state.kind === "failed" && (
        <>
          <p role="alert" className="text-danger">
            {t(LOAD_FAILURE_KEY[state.reason])}
          </p>
          {state.reason !== "not-signed-in" && (
            <RetryButton variant="secondary" onClick={reload}>
              {t("dayplan.retry")}
            </RetryButton>
          )}
        </>
      )}

      {state.kind === "ready" && (
        <PlanView
          plan={state.plan}
          refreshing={day.refreshing}
          note={note}
          offline={offline}
          acting={acting}
          onAccept={acceptAll}
          onAction={run}
          onAnswer={answerSwap}
          onOffer={offerSwap}
          offer={offer}
          onOfferChange={setOffer}
        />
      )}
    </section>
  );
}

/**
 * What the last action said. The two live regions are always in the page, so text arriving in them is
 * announced: a status for a stale screen that was refreshed, an alert when something failed.
 */
function Notice({ notice }: { notice: ActionNotice | null }) {
  const { t } = useI18n();
  const lines = (tone: ActionNotice["tone"], className: string) =>
    notice?.tone === tone &&
    notice.keys.map((key) => (
      <p key={key} className={`mt-0 mb-3 font-semibold ${className}`}>
        {t(key)}
      </p>
    ));
  return (
    <>
      <div role="status">{lines("status", "")}</div>
      <div role="alert">{lines("alert", "text-danger")}</div>
    </>
  );
}

const EMPTY_MINE = {
  drained: "dayplan.mine.empty.drained",
  "no-baseline": "dayplan.mine.empty.noBaseline",
  "nothing-due": "dayplan.mine.empty",
} as const satisfies Record<NoTasksReason, MessageKey>;

/** Why the Resident has no Tasks today; without a Baseline it also points to where to set one. */
function EmptyMine({ reason }: { reason: NoTasksReason | null }) {
  const { t } = useI18n();
  // Without a known Check-in the reason is unknown, so say nothing rather than guess.
  if (!reason) return null;
  return (
    <>
      <p className="my-0 text-text-muted">{t(EMPTY_MINE[reason])}</p>
      {reason === "no-baseline" && (
        <p className="mt-1 mb-0">
          <Link to={ME_PATH} className="font-semibold text-brand underline">
            {t("dayplan.mine.empty.noBaseline.link")}
          </Link>
        </p>
      )}
    </>
  );
}

function PlanView({
  plan,
  refreshing,
  note,
  offline,
  acting,
  onAccept,
  onAction,
  onAnswer,
  onOffer,
  offer,
  onOfferChange,
}: {
  plan: DayPlan;
  /** The Day Plan is being read again behind what is on screen. */
  refreshing: boolean;
  note: EnergyNote | null;
  /** The browser has no connection: every action waits, and the first card with actions says why. */
  offline: boolean;
  acting: Acting;
  onAccept(): void;
  onAction(action: TaskAction, task: PlanTask): void;
  onAnswer(action: SwapAction, swapId: string): void;
  onOffer(offeredTaskId: string, requestedTaskId: string): Promise<void>;
  offer: SwapOffering | null;
  onOfferChange(offer: SwapOffering | null): void;
}) {
  const { t, locale } = useI18n();
  // Every button waits while anything runs, and while offline; only the pressed one shows its spinner.
  const busy = acting !== null || offline;
  const proposed = proposedCount(plan);
  const view = dayView(plan, note);
  const allDone = view === "all-done";
  const others = otherRows(plan.others);
  const { home } = useShell();
  const timeZone = home.state.kind === "ready" ? home.state.home.timezone : null;
  // Said once, on the first card that has buttons, so it is not repeated down the list.
  const noteOn = offline ? plan.mine.find((task) => actionsFor(task, "mine").primary.length > 0)?.id : undefined;
  const card = (task: PlanTask) => (
    <TaskCard
      key={task.id}
      task={task}
      role="mine"
      today={plan.date}
      explanation={plan.explanation}
      busy={busy}
      pending={pendingAction(acting, task.id)}
      note={task.id === noteOn ? t("today.offline.actions") : undefined}
      onAction={onAction}
      onSwap={canOfferFor(plan, task) ? (_task, opener) => onOfferChange({ task, opener }) : undefined}
    />
  );

  return (
    <div className="flex flex-col gap-4">
      {!plan.planned && !plan.rejected && (
        <p role="status" className="my-0 flex items-center gap-2 font-semibold text-text-muted">
          <Clock aria-hidden="true" size={18} className="shrink-0" />
          {t("dayplan.notPlanned", { time: formatAllocationTime(plan.allocationTime, locale) })}
        </p>
      )}
      {plan.rejected && (
        <p role="status" className="my-0 text-text-muted">
          {t("dayplan.rejected")}
        </p>
      )}

      <OfferGroup
        offers={plan.planned ? plan.swaps.incoming : []}
        direction="incoming"
        acting={acting}
        offline={offline}
        onAnswer={onAnswer}
      />

      {plan.planned && allDone && (
        <EmptyState compact kind="done" icon={CircleCheck} title={t("dayplan.allDone.title")} message={t("dayplan.allDone.text")} />
      )}
      {plan.planned && !allDone && (
        <div className="flex flex-col gap-3">
          <SectionHeading
            variant="title"
            title={t("dayplan.mine.heading")}
            end={
              showAcceptAll(plan) && (
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={t("dayplan.action.acceptAll", { count: proposed })}
                  disabled={busy}
                  loading={acting?.action === "acceptAll"}
                  onClick={onAccept}
                >
                  {t("dayplan.action.acceptAll.short")}
                </Button>
              )
            }
          />
          {view === "tasks" ? (
            <ul className={LIST}>{plan.mine.map(card)}</ul>
          ) : (
            <EmptyMine reason={view === "unknown" ? null : view} />
          )}
        </div>
      )}

      <DoneToday done={plan.doneToday} rows={allDone} today={plan.date} timeZone={timeZone} refreshing={refreshing} offline={offline} />

      <OfferGroup
        offers={plan.planned ? plan.swaps.outgoing : []}
        direction="outgoing"
        acting={acting}
        offline={offline}
        onAnswer={onAnswer}
      />

      {plan.planned && <OthersList rows={others} timeZone={timeZone} />}

      <PoolList
        pool={plan.pool}
        today={plan.date}
        explanation={plan.explanation}
        allDone={allDone}
        busy={busy}
        acting={acting}
        onAction={onAction}
      />

      {offer && (
        <SwapSheet
          offered={offer.task}
          options={requestableTasks(plan)}
          offer={onOffer}
          returnFocusRef={{ current: offer.opener }}
          onClose={() => onOfferChange(null)}
        />
      )}
    </div>
  );
}
