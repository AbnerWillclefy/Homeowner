import { CircleCheck, Clock, Pause, Sparkles, type LucideIcon } from "lucide-react";
import { useEffect, useRef, type RefObject } from "react";
import { useShell } from "../../../app/components/ShellContext";
import type { DayPlan, PlanTask } from "../api/api";
import { actionsFor, pendingAction, type Acting, type TaskAction } from "../logic/actions";
import { formatAllocationTime } from "../../home/logic/allocationTimes";
import { EmptyState, SectionHeading } from "@homeowner/bedrock";
import { useI18n, type MessageKey } from "../../../shared/i18n";
import { Button as RetryButton } from "../../../shared/ui/Button";
import { LOAD_FAILURE_KEY } from "../logic/failureMessages";
import { dayView, type DayView } from "../logic/dayView";
import { planTimePassed } from "../logic/markDone";
import { otherRows } from "../logic/others";
import { DoneToday } from "./DoneToday";
import { OthersList } from "./OthersList";
import { PoolList } from "./PoolList";
import { useReportFirstLoad } from "../../../shared/ui/PageLoading";
import { DayPlanSkeleton } from "./DayPlanSkeleton";
import { TaskCard } from "./TaskCard";
import type { ActionNotice, useDayPlan } from "../hooks/useDayPlan";

/** The "Suas tarefas" heading: where Today moves focus after the weekly insight is dismissed. */
export const MINE_HEADING_ID = "today-mine-heading";

const LIST = "m-0 flex list-none flex-col gap-3 p-0";

type Day = ReturnType<typeof useDayPlan>;

/**
 * Today's Day Plan: your Tasks, other Residents' Tasks and the pool that remains, and what you did today. A Day
 * Plan is a proposal: you refuse, take or complete Tasks, and the plan only changes from the server's
 * answer. Rendered inside the Home section, so it only exists while the signed-in User has a Home. The owner
 * loads the plan. A day with no Tasks says why in words (a rest day, nothing proposed, a plan made without you, or the plan not made yet); in a
 * Home with no Chores the owner shows that instead of this section.
 */
export function TodaySection({
  day,
  offline,
  headingId,
  headingRef,
}: {
  day: Day;
  /** The browser has no connection, so every action is disabled. */
  offline: boolean;
  /** The id of the page's header title, which names this section. */
  headingId: string;
  /** The header title's element: where focus returns after the plan changed. */
  headingRef: RefObject<HTMLHeadingElement | null>;
}) {
  const { t } = useI18n();
  const { state, reload, run, acting, notice, changed } = day;
  // The page's one status announces the wait; the skeleton shows after 300ms and only for a first load.
  const showSkeleton = useReportFirstLoad(state.kind === "loading");
  const section = useRef<HTMLElement>(null);

  // A Task that leaves its list takes its button with it, so focus would fall to <body>. Bring it back to the
  // section's heading, unless focus is still on something inside the section. `preventScroll`: the heading is at
  // the top of the section, and a plain focus() would scroll the page up to it.
  useEffect(() => {
    if (changed === 0) return;
    const active = document.activeElement;
    if (!(active instanceof HTMLElement) || active === section.current || !section.current?.contains(active)) {
      headingRef.current?.focus({ preventScroll: true });
    }
  }, [changed, headingRef]);

  // Desfazer and Retry remove their own button, so focus goes to the title first.
  const focusHeading = () => headingRef.current?.focus({ preventScroll: true });

  return (
    <section ref={section} aria-labelledby={headingId} className="mt-0">
      <Notice notice={notice} />

      {showSkeleton && <DayPlanSkeleton />}
      {state.kind === "failed" && (
        <>
          <p role="alert" className="my-2 text-danger">
            {t(LOAD_FAILURE_KEY[state.reason])}
          </p>
          {state.reason !== "not-signed-in" && (
            <RetryButton
              variant="secondary"
              onClick={() => {
                focusHeading();
                void reload();
              }}
            >
              {t("dayplan.retry")}
            </RetryButton>
          )}
        </>
      )}

      {state.kind === "ready" && (
        <PlanView
          plan={state.plan}
          offline={offline}
          acting={acting}
          onAction={run}
          headingRef={headingRef}
          onUndo={focusHeading}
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

const EMPTY = {
  before: { icon: Clock, title: "dayplan.empty.before.title", text: "dayplan.empty.before.text" },
  rest: { icon: Pause, title: "dayplan.empty.rest.title", text: "dayplan.empty.rest.text" },
  "nothing-proposed": { icon: Sparkles, title: "dayplan.empty.nothing.title", text: "dayplan.empty.nothing.text" },
  "without-you": { icon: Clock, title: "dayplan.empty.withoutYou.title", text: "dayplan.empty.withoutYou.text" },
} as const satisfies Partial<Record<DayView, { icon: LucideIcon; title: MessageKey; text: MessageKey }>>;

// The "before" day once its time has passed in the Home: no clock time.
const SOON = { icon: Clock, title: "dayplan.empty.soon.title", text: "dayplan.empty.soon.text" } as const;

const emptyOf = (view: DayView) =>
  view === "before" || view === "rest" || view === "nothing-proposed" || view === "without-you" ? EMPTY[view] : null;

function PlanView({
  plan,
  offline,
  acting,
  onAction,
  headingRef,
  onUndo,
}: {
  plan: DayPlan;
  /** The browser has no connection: every action waits, and the first card with actions says why. */
  offline: boolean;
  acting: Acting;
  onAction(action: TaskAction, task: PlanTask): void;
  headingRef: RefObject<HTMLHeadingElement | null>;
  /** A card's Desfazer was pressed. */
  onUndo(): void;
}) {
  const { t, locale } = useI18n();
  // Every button waits while anything runs, and while offline; only the pressed one shows its spinner.
  const busy = acting !== null || offline;
  const view = dayView(plan);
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
    />
  );

  const time = formatAllocationTime(plan.allocationTime, locale);
  // A day with no Tasks of yours says why in words, in the place the Tasks would be. A refused plan says so on its own.
  const soon = view === "before" && timeZone !== null && planTimePassed(timeZone, plan.allocationTime);
  const why = plan.rejected ? null : soon ? SOON : emptyOf(view);

  return (
    <div className="flex flex-col gap-4">
      {plan.rejected && (
        <p role="status" className="my-0 text-text-muted">
          {t("dayplan.rejected")}
        </p>
      )}

      {allDone && <EmptyState compact kind="done" icon={CircleCheck} title={t("dayplan.allDone.title")} message={t("dayplan.allDone.text")} />}
      {why && <EmptyState compact icon={why.icon} title={t(why.title)} message={t(why.text, { time })} />}
      {plan.mine.length > 0 && (
        <div className="flex flex-col gap-3">
          <SectionHeading variant="title" id={MINE_HEADING_ID} title={t("dayplan.mine.heading")} />
          <ul className={LIST}>{plan.mine.map(card)}</ul>
        </div>
      )}

      <DoneToday done={plan.doneToday} rows={allDone} timeZone={timeZone} onUndo={onUndo} />

      {plan.planned && <OthersList rows={others} timeZone={timeZone} today={plan.date} busy={busy} headingRef={headingRef} />}

      {view !== "before" && (
        <PoolList
          pool={plan.pool}
          today={plan.date}
          explanation={plan.explanation}
          allDone={allDone}
          busy={busy}
          acting={acting}
          onAction={onAction}
        />
      )}
    </div>
  );
}
