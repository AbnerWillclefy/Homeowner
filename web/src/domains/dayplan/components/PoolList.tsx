import { useRef, useState } from "react";
import { Badge, Button, List, Row, SectionHeading } from "@homeowner/bedrock";
import { Clock } from "lucide-react";
import { ChoreIcon } from "@homeowner/bedrock/home";
import { useI18n } from "../../../shared/i18n";
import { categoryLabel, labelText } from "../../profile/logic/labels";
import type { Explanation, PlanTask } from "../api/api";
import { actionsFor, pendingAction, type Acting, type TaskAction } from "../logic/actions";
import { useTaskFacts } from "../hooks/useTaskFacts";
import { TaskSheet } from "./TaskSheet";

/**
 * "Ainda por fazer": the Tasks nobody has, as one compact list. A row opens the Task's Sheet; Pegar takes it
 * (a two-person Task has no Pegar). `allDone` words the heading's caption for a day when your own Tasks are done.
 */
export function PoolList({
  pool,
  today,
  explanation,
  allDone,
  busy,
  acting,
  onAction,
}: {
  pool: PlanTask[];
  today: string;
  explanation?: Explanation;
  allDone: boolean;
  /** An action runs, or the app is offline: every Pegar waits. */
  busy: boolean;
  acting: Acting;
  onAction(action: TaskAction, task: PlanTask): void;
}) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-4">
      <SectionHeading
        variant="title"
        title={t("dayplan.pool.heading")}
        end={pool.length > 0 && <span className="caption text-text-muted">{t(allDone ? "dayplan.pool.caption.done" : "dayplan.pool.caption")}</span>}
      />
      {pool.length === 0 ? (
        <p className="my-0 caption text-text-muted">{t("dayplan.pool.empty")}</p>
      ) : (
        <List>
          {pool.map((task) => (
            <PoolRow key={task.id} task={task} today={today} explanation={explanation} busy={busy} pending={pendingAction(acting, task.id)} onAction={onAction} />
          ))}
        </List>
      )}
    </div>
  );
}

function PoolRow({
  task,
  today,
  explanation,
  busy,
  pending,
  onAction,
}: {
  task: PlanTask;
  today: string;
  explanation?: Explanation;
  busy: boolean;
  pending: TaskAction | null;
  onAction(action: TaskAction, task: PlanTask): void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  // The row's open button gets focus back when the Sheet closes (iOS Safari does not focus a tapped button).
  const opener = useRef<HTMLElement | null>(null);
  const { primary, menu } = actionsFor(task, "pool");
  const { category, due, dueKind, reason, lateAgo, effort } = useTaskFacts(task, "pool", today);
  // A Task that waits for its rescue day says how late it is, never a date: the API does not give one.
  const dueText = lateAgo ?? (dueKind === "today" ? t("dayplan.pool.dueToday") : dueKind === "past" ? due : null);
  // A waiting Task is told by its lateness alone, as the artboard draws it: no Effort.
  const meta = [labelText(t, categoryLabel(category.id)), lateAgo ? null : effort.name, dueText].filter(Boolean).join(" · ");

  return (
    <>
      <Row
        className="relative isolate"
        leading={<ChoreIcon category={category} />}
        title={task.choreName}
        caption={
          // The stretched button makes the whole row open the Task; its name says which Task, then the visible words.
          <button
            type="button"
            ref={(el) => void (opener.current = el)}
            onClick={() => setOpen(true)}
            className="max-w-full cursor-pointer truncate text-left outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-focus"
          >
            <span className="sr-only">{task.choreName}. </span>
            {meta}
          </button>
        }
        below={lateAgo && reason ? <Badge tone="neutral" icon={Clock}>{reason}</Badge> : undefined}
        trailing={
          primary.includes("take") && (
            <span className="relative z-10">
              <Button
                variant="secondary"
                aria-label={t("dayplan.action.take.named", { task: task.choreName })}
                disabled={busy}
                loading={pending === "take"}
                onClick={() => onAction("take", task)}
              >
                {t("dayplan.action.take")}
              </Button>
            </span>
          )
        }
      />
      {open && (
        <TaskSheet
          onClose={() => setOpen(false)}
          task={task}
          role="pool"
          today={today}
          due={due}
          reason={reason}
          lateAgo={lateAgo}
          explanation={explanation}
          effort={effort}
          actions={{ primary, menu }}
          busy={busy}
          onAction={(action) => onAction(action, task)}
          returnFocusRef={opener}
        />
      )}
    </>
  );
}
