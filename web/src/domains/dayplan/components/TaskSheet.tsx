import { Check, ChevronLeft, CircleCheck, Pencil, Sparkles } from "lucide-react";
import { Banner, Button, Card, DescriptionList, Menu, Sheet, type DescriptionListItem, type MenuItem } from "@homeowner/bedrock";
import { ChoreIcon, Effort, type EffortProps } from "@homeowner/bedrock/home";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState, type RefObject } from "react";
import { Link, useNavigate } from "react-router";
import { useShell } from "../../../app/components/ShellContext";
import { CHORES_PATH } from "../../../app/logic/routes";
import { choresQuery } from "../../chores/api/queries";
import { EDIT_PARAM } from "../../chores/components/ChoresSection";
import { choreCategory } from "../../chores/logic/choreCategory";
import { categoryLabel, demandLabel, importanceLabel, labelText } from "../../profile/logic/labels";
import { useI18n, type MessageKey } from "../../../shared/i18n";
import type { Explanation, PlanTask } from "../api/api";
import { planActions, type TaskAction, type TaskActions, type TaskRole } from "../logic/actions";
import { recordFailureKey } from "../logic/failureMessages";
import { EXPLANATION_SOURCES } from "../logic/explanationSource";
import { lastDoneText } from "../logic/lastDone";
import { RESCUE_DAY } from "../logic/reasons";
import { initialPicks, stillNeeded } from "../logic/markDone";
import { useRecordCompletion } from "../hooks/useRecordCompletion";
import { ResidentChecklist } from "../../residents/components/ResidentChecklist";
import { ResidentsError } from "../../residents/components/ResidentsError";

// What the Task's state says in the subtitle: proposed to you, another Resident's, or still in the pool.
const STATE_KEYS = {
  mine: "dayplan.task.sheet.state.proposed",
  other: "dayplan.task.sheet.state.other",
  pool: "dayplan.task.sheet.state.pool",
} as const satisfies Record<string, MessageKey>;

const ACTION_LABEL = {
  refuse: "dayplan.action.refuse",
  take: "dayplan.action.take",
  done: "dayplan.action.done",
} as const satisfies Record<TaskAction, MessageKey>;

/** What the footer says after "Salvar": it was recorded, or why it was not. Not undoable: it is corrected from the Home history. */
type Outcome = { tone: "positive" | "warning" | "danger"; message: string };

/**
 * The whole story of one Task, in a Sheet: why it is here (the full reason, and for your own Tasks the day's
 * explanation), its facts (Effort, when it is due, Importance, when it was last done, Demands, people), the ⋯ menu
 * (edit the Chore, Done on a pool Task, and "Registrar conclusão" on another Resident's Task) and the Task's actions
 * at the foot, the same the card has (`onAction`). "Registrar conclusão" is the same Sheet's next step, "Quem fez?":
 * every Resident of the Home as a checkbox row, the Task's `holders` checked, and Salvar enabled once as many as the
 * Chore takes are checked, with the reason in text. Saving is sent at once (no Desfazer) and the Sheet stays open
 * on the Task with what happened; a mistake is corrected in the Histórico. Mounted only while open, so the Chores are read only when someone looks. An action closes it,
 * and the plan's own notice and Undo toast say the rest. Closing returns focus to the card's open button.
 */
export function TaskSheet({
  onClose,
  task,
  role,
  today,
  due,
  reason,
  lateAgo,
  explanation,
  effort,
  actions,
  busy,
  onAction,
  returnFocusRef,
  holders = [],
}: {
  onClose(): void;
  /** The card's open button, where focus returns on close. */
  returnFocusRef: RefObject<HTMLElement | null>;
  task: PlanTask;
  role: TaskRole;
  /** The plan's day, "YYYY-MM-DD", for "Hoje" and "Ontem" in the last-done row. */
  today: string;
  /** "Para hoje" and the like, worded by the card. */
  due: string;
  /** The why in full; null before the day is planned. */
  reason: string | null;
  /** "atrasada há 12 dias", for a Task that waited long: it takes the place of the state in the subtitle. */
  lateAgo?: string | null;
  explanation?: Explanation;
  effort: EffortProps;
  /** What `actionsFor` gives this Task: the footer buttons and the menu's one-step actions. */
  actions: TaskActions;
  /** An action is running somewhere in the plan. */
  busy: boolean;
  onAction(action: TaskAction): void;
  /** Who holds the Task, for another Resident's Task: they start checked in "Quem fez?". */
  holders?: string[];
}) {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const { residents } = useShell();
  const category = choreCategory(task.category);
  // The Demands live on the Chore, not on the Task. Until the Chores are read the row is left out rather than guessed.
  const chore = useQuery(choresQuery).data?.find((c) => c.id === task.choreId);
  const source = explanation && role === "mine" ? EXPLANATION_SOURCES[explanation.source] : null;

  const run = (action: TaskAction) => {
    onAction(action);
    onClose();
  };

  // "Quem fez?": null checks nothing yet; opening it checks the holders who are still in the Home.
  const { state: roster, reload } = residents;
  const people = roster.kind === "ready" ? roster.residents : [];
  const { record, writing } = useRecordCompletion();
  const [step, setStep] = useState<"task" | "who">("task");
  const [picked, setPicked] = useState<string[]>([]);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const toolsRef = useRef<HTMLSpanElement>(null);
  const backToMenu = useRef(false);
  const whoId = useId();
  const need = stillNeeded(task.people, picked.length);
  const list = new Intl.ListFormat(locale, { type: "conjunction" });
  const sending = busy || writing;
  // Back from the picker puts focus on the ⋯ button that opened it (the button is mounted again with the Task's step).
  useEffect(() => {
    if (step === "task" && backToMenu.current) {
      backToMenu.current = false;
      toolsRef.current?.querySelector("button")?.focus();
    }
  }, [step]);

  const openPicker = () => {
    setPicked(initialPicks(holders, people));
    setOutcome(null);
    setStep("who");
  };
  const back = () => {
    backToMenu.current = true;
    setOutcome(null);
    setStep("task");
  };
  const save = async () => {
    setOutcome(null);
    const result = await record(task.choreId, picked);
    if (result.kind === "ok") {
      const names = people.filter((r) => picked.includes(r.id)).map((r) => r.name);
      setOutcome({ tone: "positive", message: t("dayplan.markDone.recorded", { names: list.format(names) }) });
      setStep("task");
      return;
    }
    const message = t(recordFailureKey(result));
    // A conflict is final: it was recorded already. Any other failure keeps the choice, so Salvar can be tried again.
    if (result.kind === "conflict") setStep("task");
    setOutcome({ tone: result.kind === "conflict" ? "warning" : "danger", message });
  };
  // Once recorded (or found recorded already) there is nothing left to record.
  const closedOut = outcome !== null && step === "task";

  const items: MenuItem[] = [
    ...actions.menu.flatMap((action): MenuItem[] =>
      action === "markDone"
        ? closedOut ? [] : [{ label: t("dayplan.action.markDone"), icon: CircleCheck, disabled: sending, onSelect: openPicker }]
        : [],
    ),
    { label: t("dayplan.task.sheet.edit"), icon: Pencil, onSelect: () => navigate(`${CHORES_PATH}?${EDIT_PARAM}=${encodeURIComponent(task.choreId)}`) },
    ...planActions(actions.menu).map((action) => ({ label: t(ACTION_LABEL[action]), icon: Check, disabled: busy, onSelect: () => run(action) })),
  ];

  const rows: DescriptionListItem[] = [
    { label: t("dayplan.task.sheet.row.effort"), value: <Effort {...effort} className="text-text" /> },
    { label: t("dayplan.task.sheet.row.due"), value: due },
    { label: t("dayplan.task.sheet.row.importance"), value: labelText(t, importanceLabel(task.importance)) },
    ...(task.lastDone
      ? [{
          label: t("dayplan.task.sheet.row.last"),
          value: lastDoneText(t, locale, today, task.lastDone.date, task.lastDone.residentIds.flatMap((id) => residents.byResidentId(id)?.name ?? [])),
        }]
      : []),
    ...(chore
      ? [{
          label: t("dayplan.task.sheet.row.demands"),
          value: <span className="inline-block max-w-56 whitespace-normal [overflow-wrap:anywhere]">{chore.demands.length > 0 ? chore.demands.map((id) => labelText(t, demandLabel(id))).join(", ") : t("dayplan.task.sheet.demands.none")}</span>,
        }]
      : []),
    ...(task.people === 2 || task.with ? [{ label: t("dayplan.task.sheet.row.people"), value: t("chores.item.people.two") }] : []),
  ];

  const named = (action: TaskAction) => (
    <Button
      key={action}
      size="lg"
      variant={action === "refuse" ? "secondary" : "primary"}
      icon={action === "done" ? Check : undefined}
      disabled={busy}
      className="flex-1"
      onClick={() => run(action)}
    >
      {t(ACTION_LABEL[action])}
    </Button>
  );

  const who = step === "who";
  // The artboard leaves another Resident's Task a footer with nothing in it until something is recorded: the room stays, with the banner in it later.
  // The rescue artboard ends its facts 8px closer to the buttons than the others do.
  const bodyPad = outcome ? "pb-1" : role === "other" ? "pb-6" : lateAgo ? "pb-2" : "pb-4";
  // "com a Ana": who has it, when they can be named; a Resident who left the Home leaves the generic "de outro morador".
  const heldBy = holders.flatMap((id) => residents.byResidentId(id)?.name ?? []);
  const state =
    role === "other" && heldBy.length > 0
      ? t("dayplan.task.sheet.state.with", { names: list.format(heldBy) })
      : t(STATE_KEYS[role]);
  const banner = outcome && (
    <Banner tone={outcome.tone}>{outcome.message}</Banner>
  );

  return (
    <Sheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={who ? t("dayplan.markDone.who") : task.choreName}
      subtitle={who ? task.choreName : `${labelText(t, categoryLabel(category.id))} · ${lateAgo ?? state}`}
      closeLabel={t("dayplan.task.sheet.close")}
      returnFocusRef={returnFocusRef}
      leading={
        who ? (
          <Button variant="secondary" size="sm" className="size-control-sm! shrink-0 rounded-full bg-surface-hover px-0 border-transparent" autoFocus onClick={back}>
            <ChevronLeft className="size-4" aria-hidden />
            <span className="sr-only">{t("dayplan.markDone.back")}</span>
          </Button>
        ) : (
          <ChoreIcon category={category} size="lg" />
        )
      }
      tools={who ? undefined : <span ref={toolsRef} className="contents"><Menu filled presentation="dropdown" label={t("dayplan.task.menu", { task: task.choreName })} closeLabel={t("dayplan.task.sheet.close")} items={items} /></span>}
      footer={
        who ? (
          <>
            <span role="status" className="caption text-text-muted">
              {need > 0 ? t("dayplan.markDone.more", { n: need }) : t("dayplan.markDone.ready", { count: picked.length })}
            </span>
            {banner}
            <Button size="lg" className="w-full" disabled={need > 0 || sending} loading={writing} onClick={() => void save()}>
              {t("dayplan.markDone.save")}
            </Button>
          </>
        ) : actions.primary.length > 0 ? (
          <div className="flex gap-2">{actions.primary.map(named)}</div>
        ) : (
          banner || undefined
        )
      }
    >
      {who ? (
        <div className="flex flex-col gap-4 pb-1">
          <span id={whoId} className="sr-only">{t("dayplan.markDone.who")}</span>
          {roster.kind === "failed" && <ResidentsError onRetry={reload} />}
          {roster.kind === "ready" && (
            <ResidentChecklist
              labelledBy={whoId}
              residents={roster.residents}
              selected={picked}
              onChange={setPicked}
              caption={(resident) => (holders.includes(resident.id) ? t("dayplan.markDone.held") : undefined)}
            />
          )}
          <span className="caption text-text-muted">{t("dayplan.markDone.note")}</span>
        </div>
      ) : (
      <div className={`flex flex-col gap-4 [overflow-wrap:anywhere] ${bodyPad}`}>
        {/* Another Resident's Task has no why of yours to tell: its artboard goes straight to the facts. */}
        {role !== "other" && (
          <Card variant="compact" className="gap-2">
            {/* The rescue artboard sets its label at 16px of line; the others at 20px. */}
            <div className={`flex items-center gap-2 text-text-muted ${lateAgo ? "caption font-medium" : "card-label"}`}>
              <Sparkles className="size-4" aria-hidden />
              {t(role === "mine" ? "dayplan.task.sheet.why" : "dayplan.task.sheet.why.other")}
            </div>
            {reason && <p className="body my-0">{reason}</p>}
            {explanation && source && (
              <>
                {/* A rescue Task is told by its own sentence: the day's detail (a light day) would contradict it. */}
                {task.reason !== RESCUE_DAY && <p className="body my-0 text-text-muted">{explanation.detail[locale]}</p>}
                <span className="caption text-text-muted">{t(source.labelKey)}</span>
              </>
            )}
          </Card>
        )}

        <DescriptionList divided items={rows} />

        {task.suggestTwoPerson && task.people !== 2 && role !== "other" && (
          <p className="my-0 flex flex-wrap items-center gap-x-2 text-sm">
            <span>{t("dayplan.task.suggestTwoPerson")}</span>
            <Link
              to={`${CHORES_PATH}?${EDIT_PARAM}=${encodeURIComponent(task.choreId)}`}
              aria-label={t("dayplan.task.suggestTwoPerson.action.named", { task: task.choreName })}
              className="inline-flex min-h-11 items-center font-semibold underline underline-offset-[0.2em]"
            >
              {t("dayplan.task.suggestTwoPerson.action")}
            </Link>
          </p>
        )}
      </div>
      )}
    </Sheet>
  );
}
