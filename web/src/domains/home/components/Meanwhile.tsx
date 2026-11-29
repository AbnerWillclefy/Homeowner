import { ChevronRight } from "lucide-react";
import { Link } from "react-router";
import { List, Row, SectionHeading } from "@homeowner/bedrock";
import { useShell } from "../../../app/components/ShellContext";
import { residentPath } from "../../../app/logic/routes";
import { useI18n } from "../../../shared/i18n";
import type { DayPlan } from "../../dayplan/api/api";
import { Avatar } from "../../residents/components/Avatar";

/**
 * "Enquanto isso", under the Energy question: the other Residents who already checked in today, each with how many Tasks
 * they have for the day. Only that they checked in, never their Energy level (it stays private). Nothing renders
 * when nobody else has.
 */
export function Meanwhile({ plan }: { plan: DayPlan | null }) {
  const { t } = useI18n();
  const { residents } = useShell();
  const others = residents.state.kind === "ready" ? residents.state.residents.filter((r) => !r.you && r.checkedInToday) : [];
  if (others.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <SectionHeading variant="label" title={t("today.meanwhile.heading")} />
      <List>
        {others.map((resident) => {
          const theirs = plan?.others.find((o) => o.residentId === resident.id);
          const count = theirs ? theirs.tasks.length + theirs.done.length : 0;
          return (
            <Row
              key={resident.id}
              asChild
              leading={<Avatar resident={resident} />}
              title={t("today.meanwhile.checkedIn", { name: resident.name })}
              caption={t("today.meanwhile.tasks", { count })}
              trailing={<ChevronRight aria-hidden className="size-5 text-text-muted" />}
            >
              <Link to={residentPath(resident.id)} />
            </Row>
          );
        })}
      </List>
    </div>
  );
}
