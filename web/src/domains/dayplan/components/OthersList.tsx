import { CircleCheck } from "lucide-react";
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

const ROW_KEYS = {
  done: "dayplan.others.row.done",
  committed: "dayplan.others.row.committed",
  proposed: "dayplan.others.row.proposed",
} as const;

/**
 * "Dos outros": every other Resident's Tasks as one compact list, done first. A row says who holds it and, for a done
 * Task, when it was done, and opens the first holder's page. Only the Residents' own Tasks and Completions are read
 * (`others`), so there is nothing to act on here.
 */
export function OthersList({ rows, timeZone }: { rows: OtherRow[]; timeZone: string | null }) {
  const { t, locale } = useI18n();
  const { residents } = useShell();
  const caption = othersCaption(rows);
  if (!caption) return null;
  const nameOf = (id: string) => residents.byResidentId(id)?.name ?? t("dayplan.others.someone");
  const progress =
    caption.residentId === null
      ? t("dayplan.others.progress.all", { done: caption.done, total: caption.total, count: caption.total })
      : t("dayplan.others.progress", { name: nameOf(caption.residentId), done: caption.done, total: caption.total, count: caption.total });
  const list = new Intl.ListFormat(locale, { type: "conjunction" });

  return (
    <div className="flex flex-col gap-4">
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
          // A Resident who left the Home has no page: the row is plain.
          return first ? (
            <Row key={row.id} asChild {...props}>
              <Link to={residentPath(first.id)} />
            </Row>
          ) : (
            <Row key={row.id} {...props} />
          );
        })}
      </List>
    </div>
  );
}
