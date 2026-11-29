import { CircleCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { Button, List, Row, SectionHeading } from "@homeowner/bedrock";
import { ChoreIcon, TaskCard } from "@homeowner/bedrock/home";
import { useI18n } from "../../../shared/i18n";
import { useHeldWrite } from "../../../shared/undo/useUndoable";
import { choreCategory } from "../../chores/logic/choreCategory";
import { categoryLabel, labelText } from "../../profile/logic/labels";
import { ChangeTimeAction } from "../../residents/components/ChangeTimeAction";
import type { CompletedTask } from "../api/api";
import { formatTime } from "../logic/format";

/**
 * "Concluídas hoje": what you finished today. By default each is a dashed Task card (Main's artboard) with Desfazer
 * while its Completion is still held (ADR 0029) and Change time once it is sent; with `rows` (the all-done day) it
 * is a compact list with a check. Nothing renders without a Completion.
 */
export function DoneToday({
  done,
  rows = false,
  today,
  timeZone,
  refreshing,
  offline = false,
}: {
  done: CompletedTask[];
  rows?: boolean;
  /** The plan's day, for Change time's bounds. */
  today: string;
  /** The Home's zone; without it Change time is left out. */
  timeZone: string | null;
  /** The Day Plan is being read again behind what is on screen. */
  refreshing: boolean;
  /** The browser has no connection, so Change time is left out (Desfazer only drops a local held write). */
  offline?: boolean;
}) {
  const { t, locale } = useI18n();
  const { held, undo } = useHeldWrite();
  // The Completion just moved: its row stays, dimmed and busy, until the Day Plan read behind it answers.
  const [movedId, setMovedId] = useState<string | null>(null);
  useEffect(() => {
    if (!refreshing) setMovedId(null);
  }, [refreshing]);
  if (done.length === 0) return null;
  const heading = <SectionHeading variant="label" title={t("dayplan.done.heading")} />;

  if (rows) {
    return (
      <div className="flex flex-col gap-2">
        {heading}
        <List>
          {done.map((item) => {
            const category = choreCategory(item.category);
            return (
              <Row
                key={item.id}
                leading={<ChoreIcon category={category} />}
                title={item.choreName}
                caption={t("dayplan.done.row", { category: labelText(t, categoryLabel(category.id)), time: formatTime(item.completedAt, locale, timeZone ?? undefined) })}
                trailing={<CircleCheck aria-hidden className="size-5 text-positive" />}
              />
            );
          })}
        </List>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {heading}
      <ul className="m-0 flex list-none flex-col gap-4 p-0">
        {done.map((item) => {
          const category = choreCategory(item.category);
          const busy = refreshing && movedId === item.id;
          const holding = held?.key === `done:${item.id}`;
          return (
            <li key={item.id} className={`my-0 list-none ${busy ? "opacity-60 motion-safe:transition-opacity motion-safe:duration-150" : ""}`} aria-busy={busy || undefined}>
              <TaskCard
                done
                category={category}
                categoryLabel={labelText(t, categoryLabel(category.id))}
                name={item.choreName}
                caption={t("dayplan.done.at", { time: formatTime(item.completedAt, locale, timeZone ?? undefined) })}
                trailing={
                  holding ? (
                    <Button variant="ghost" size="sm" aria-label={t("dayplan.done.undo.named", { task: item.choreName })} onClick={() => undo(held.id)}>
                      {t("undo.action")}
                    </Button>
                  ) : !offline && timeZone !== null && item.completionId !== undefined ? (
                    <ChangeTimeAction
                      completion={{ id: item.completionId, choreName: item.choreName, completedAt: item.completedAt }}
                      today={today}
                      timeZone={timeZone}
                      compact
                      onMoved={() => setMovedId(item.id)}
                    />
                  ) : undefined
                }
              />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
