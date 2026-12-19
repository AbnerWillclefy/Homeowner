import { useRef, useState } from "react";
import { TaskCard as HomeTaskCard, type TaskAction as HomeAction } from "@homeowner/bedrock/home";
import type { MenuItem } from "@homeowner/bedrock";
import { Check, Pencil } from "lucide-react";
import { useNavigate } from "react-router";
import { CHORES_PATH } from "../../../app/logic/routes";
import { EDIT_PARAM } from "../../chores/components/ChoresSection";
import type { Explanation, PlanTask } from "../api/api";
import { useI18n, type MessageKey } from "../../../shared/i18n";
import { actionsFor, planActions, type TaskAction, type TaskRole } from "../logic/actions";
import { categoryLabel, labelText } from "../../profile/logic/labels";
import { useTaskFacts } from "../hooks/useTaskFacts";
import { TaskSheet } from "./TaskSheet";

interface Props {
  task: PlanTask;
  /**
   * Where the Task sits: yours, another Resident's or the pool. It decides whether the reason says why it was
   * given to someone or why it is still in the pool, and which actions it has.
   */
  role: TaskRole;
  /** The plan's day, "YYYY-MM-DD", to say whether the Task is due today. */
  today: string;
  /** The day's explanation, which the Sheet shows on your own Tasks. */
  explanation?: Explanation;
  /** An action is running somewhere in the plan, so every button is disabled. */
  busy: boolean;
  /** This card's own action in flight, which shows the spinner; null when it is another card's or none. */
  pending: TaskAction | null;
  onAction(action: TaskAction, task: PlanTask): void;
  /** Said under the actions, such as why they are disabled. */
  note?: string;
}

// Each action's visible label and its accessible name, which says which Task and starts with the visible
// label so voice control ("tap Concluir") finds it.
const ACTION_LABELS: Record<TaskAction, { label: MessageKey; named: MessageKey }> = {
  refuse: { label: "dayplan.action.refuse", named: "dayplan.action.refuse.named" },
  take: { label: "dayplan.action.take", named: "dayplan.action.take.named" },
  done: { label: "dayplan.action.done", named: "dayplan.action.done.named" },
};

/**
 * One Task in the Day Plan, in the Home layer's card: its Category (named in text), the Chore, its Effort and
 * the one-line why, with only the buttons that make sense now (`actionsFor`) and the rest in its ⋯ menu.
 * Tapping the card opens its Sheet with the whole story. This only feeds the presentational card; which
 * actions a Task has is decided in `logic/actions.ts`.
 */
export function TaskCard({ task, role, today, explanation, busy, pending, onAction, note }: Props) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const item = useRef<HTMLLIElement>(null);
  // The card's name button opens the Sheet and gets focus back when it closes (iOS Safari does not focus a tapped button).
  const opener = useRef<HTMLElement | null>(null);
  const { primary, menu } = actionsFor(task, role);

  const { category, due, dueText, reason, story, late, lateAgo, effort } = useTaskFacts(task, role, today);

  const named = (action: TaskAction) => t(ACTION_LABELS[action].named, { task: task.choreName });
  const button = (action: TaskAction): HomeAction => ({
    label: t(ACTION_LABELS[action].label),
    ariaLabel: named(action),
    icon: action === "done" ? Check : undefined,
    // Recusar is the quiet one beside Concluir.
    variant: action === "refuse" ? "secondary" : "primary",
    disabled: busy,
    loading: pending === action,
    onClick: () => onAction(action, task),
  });
  const menuItem = (action: TaskAction): MenuItem => ({
    label: t(ACTION_LABELS[action].label),
    disabled: busy,
    onSelect: () => onAction(action, task),
  });

  // Your own card draws a ⋯ menu as its artboard does; its one item is the Sheet menu's edit of the Chore.
  const menuItems: MenuItem[] = [
    ...(role === "mine"
      ? [{ label: t("dayplan.task.sheet.edit"), icon: Pencil, onSelect: () => navigate(`${CHORES_PATH}?${EDIT_PARAM}=${encodeURIComponent(task.choreId)}`) }]
      : []),
    ...planActions(menu).map(menuItem),
  ];

  return (
    <li ref={item} className="my-0 list-none">
      <HomeTaskCard
        category={category}
        categoryLabel={labelText(t, categoryLabel(category.id))}
        name={task.choreName}
        effort={effort}
        why={reason ?? due}
        late={late ?? undefined}
        onOpen={() => {
          opener.current = item.current?.querySelector<HTMLElement>("h3 button") ?? null;
          setOpen(true);
        }}
        menu={
          menuItems.length > 0
            ? {
                label: t("dayplan.task.menu", { task: task.choreName }),
                closeLabel: t("dayplan.task.sheet.close"),
                items: menuItems,
              }
            : undefined
        }
        actions={primary.map(button)}
        note={primary.length > 0 ? note : undefined}
      />
      {/* Mounted only while open: it reads the Chores for the Demands, which no closed card should. */}
      {open && (
        <TaskSheet
          onClose={() => setOpen(false)}
          task={task}
          role={role}
          today={today}
          due={dueText}
          lateAgo={lateAgo}
          reason={story}
          explanation={explanation}
          effort={effort}
          actions={{ primary, menu }}
          busy={busy}
          onAction={(action) => onAction(action, task)}
          returnFocusRef={opener}
        />
      )}
    </li>
  );
}
