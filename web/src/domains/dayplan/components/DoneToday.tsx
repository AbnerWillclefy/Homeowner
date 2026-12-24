import { CircleCheck } from "lucide-react";
import { Button, List, Row, SectionHeading } from "@homeowner/bedrock";
import { ChoreIcon, TaskCard } from "@homeowner/bedrock/home";
import { useI18n } from "../../../shared/i18n";
import { useHeldWrite } from "../../../shared/undo/useUndoable";
import { choreCategory } from "../../chores/logic/choreCategory";
import { categoryLabel, labelText } from "../../profile/logic/labels";
import type { CompletedTask } from "../api/api";
import { formatTime } from "../logic/format";

/**
 * "Concluídas hoje": what you finished today. By default each is a dashed Task card (Main's artboard) with Desfazer
 * while its Completion is still held (ADR 0029); correcting a sent one is done in the Histórico; with `rows` (the all-done day) it
 * is a compact list with a check. Nothing renders without a Completion.
 */
export function DoneToday({
  done,
  rows = false,
  timeZone,
  onUndo,
}: {
  done: CompletedTask[];
  rows?: boolean;
  /** The Home's zone, for the times. */
  timeZone: string | null;
  /** Desfazer was pressed: the card goes with it, so the owner moves focus. */
  onUndo(): void;
}) {
  const { t, locale } = useI18n();
  const { held, undo } = useHeldWrite();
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
          const holding = held?.key === `done:${item.id}`;
          return (
            <li key={item.id} className="my-0 list-none">
              <TaskCard
                done
                category={category}
                categoryLabel={labelText(t, categoryLabel(category.id))}
                name={item.choreName}
                caption={t("dayplan.done.at", { time: formatTime(item.completedAt, locale, timeZone ?? undefined) })}
                trailing={
                  holding ? (
                    <Button variant="ghost" size="sm" aria-label={t("dayplan.done.undo.named", { task: item.choreName })} onClick={() => {
                      undo(held.id);
                      onUndo();
                    }}>
                      {t("undo.action")}
                    </Button>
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
