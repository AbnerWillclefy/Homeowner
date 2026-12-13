import { CircleCheck } from "lucide-react";
import { useEffect, useRef, useState, type RefObject } from "react";
import { Link } from "react-router";
import { List, Row, SectionHeading } from "@homeowner/bedrock";
import { ChoreIcon } from "@homeowner/bedrock/home";
import { residentPath } from "../../../app/logic/routes";
import { useShell } from "../../../app/components/ShellContext";
import { useI18n } from "../../../shared/i18n";
import { choreCategory } from "../../chores/logic/choreCategory";
import { categoryLabel, labelText } from "../../profile/logic/labels";
import { Avatar } from "../../residents/components/Avatar";
import { formatTime } from "../logic/format";
import { othersCaption, type OtherRow } from "../logic/others";
import { OtherTaskSheet } from "./OtherTaskSheet";
import type { PlanTask } from "../api/api";

const ROW_KEYS = {
  done: "dayplan.others.row.done",
  committed: "dayplan.others.row.committed",
  proposed: "dayplan.others.row.proposed",
} as const;

/**
 * "Dos outros": every other Resident's Tasks as one compact list, done first. A row says who holds it and, for a done
 * Task, when it was done. A done row opens the first holder's page; an open one opens its Sheet, where
 * "Registrar conclusão" records that it was done and by whom.
 */
export function OthersList({
  rows,
  timeZone,
  today,
  busy,
  headingRef,
}: {
  rows: OtherRow[];
  timeZone: string | null;
  today: string;
  busy: boolean;
  /** The page's title: where focus goes when the Sheet closes and no row is left. */
  headingRef: RefObject<HTMLHeadingElement | null>;
}) {
  const { t, locale } = useI18n();
  // The Task the Sheet was opened with, kept apart from `rows`: recording moves it to the done rows, and the Sheet stays.
  const [open, setOpen] = useState<{ task: PlanTask; holders: string[] } | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const container = useRef<HTMLDivElement>(null);
  // The opener is gone once its row became a done row: focus goes back to that row, or to the page's title when no row is
  // left (recorded only for you: the Task moved to "Concluídas hoje"), because this section goes away as the Sheet closes.
  useEffect(() => {
    if (open && !opener.current?.isConnected) opener.current = container.current?.querySelector<HTMLElement>(`[data-task="${CSS.escape(open.task.id)}"]`) ?? headingRef.current;
  });

  const { residents } = useShell();
  const caption = othersCaption(rows);
  const sheet = open && <OtherTaskSheet task={open.task} holders={open.holders} today={today} busy={busy} onClose={() => setOpen(null)} returnFocusRef={opener} />;
  // No rows left, but the Sheet still shows the outcome it was opened for: it keeps its place among the siblings so it is not remounted.
  if (!caption && !open) return null;
  const nameOf = (id: string) => residents.byResidentId(id)?.name ?? t("dayplan.others.someone");
  const progress = !caption
    ? ""
    : caption.residentId === null
      ? t("dayplan.others.progress.all", { done: caption.done, total: caption.total, count: caption.total })
      : t("dayplan.others.progress", { name: nameOf(caption.residentId), done: caption.done, total: caption.total, count: caption.total });
  const list = new Intl.ListFormat(locale, { type: "conjunction" });
  return (
    <div ref={container} className="flex flex-col gap-4">
      {caption && (
        <>
      <SectionHeading variant="title" title={t("dayplan.others.heading")} end={<span className="caption text-text-muted">{progress}</span>} />
      <List>
        {rows.map((row) => {
          const category = choreCategory(row.category);
          const first = residents.byResidentId(row.residentIds[0]!);
          const props = {
            leading: <ChoreIcon category={category} />,
            title: row.choreName,
            caption: t(ROW_KEYS[row.state], {
              category: labelText(t, categoryLabel(category.id)),
              name: list.format(row.residentIds.map(nameOf)),
              time: row.completedAt ? formatTime(row.completedAt, locale, timeZone ?? undefined) : "",
            }),
            trailing:
              row.state === "done" ? <CircleCheck aria-hidden className="size-5 text-positive" /> : <Avatar size="sm" resident={first ?? null} />,
          };
          if (row.task) {
            const task = row.task;
            return (
              <Row key={row.id} asChild {...props}>
                <button
                  type="button"
                  data-task={task.id}
                  onClick={(event) => {
                    opener.current = event.currentTarget;
                    setOpen({ task, holders: row.residentIds });
                  }}
                />
              </Row>
            );
          }
          // A Resident who left the Home has no page: the row is plain.
          return first ? (
            <Row key={row.id} asChild {...props}>
              <Link to={residentPath(first.id)} data-task={row.id} />
            </Row>
          ) : (
            <Row key={row.id} {...props} />
          );
        })}
      </List>
        </>
      )}
      {sheet}
    </div>
  );
}
