import { Row } from "@homeowner/bedrock";
import { ChevronRight, Flame } from "lucide-react";
import { Link } from "react-router";
import { useI18n } from "../../../shared/i18n";
import type { DayPlan } from "../../dayplan/api/api";
import type { Resident } from "../api/api";
import { rowTarget } from "../logic/rowTarget";
import { todayProgress } from "../logic/todayProgress";
import { Avatar } from "./Avatar";

/**
 * One Resident of the Home's list, as a Bedrock `Row`: Avatar, name, and a line with the current Streak and "1 of 4
 * done today" (just the count while there is no `plan` to total; cut to one line, as the design draws it). The whole row is one link
 * and the touch target; the caller's own row carries a "You" tag. No colour or order marks anyone as ahead or behind.
 */
export function ResidentRow({ resident, plan }: { resident: Resident; plan: DayPlan | null }) {
  const { t } = useI18n();
  const progress = todayProgress(resident, plan);
  return (
    <Row
      asChild
      className="my-0"
      leading={<Avatar resident={resident} />}
      title={resident.name}
      badge={
        resident.you && (
          <span className="inline-flex shrink-0 items-center rounded-full border border-border-strong px-2 text-xs font-bold text-text-muted">
            {t("home.residents.you")}
          </span>
        )
      }
      caption={
        <>
          <Flame aria-hidden="true" size={14} className="inline align-text-bottom text-warning" /> {t("home.residents.streak", { count: resident.streak })} ·{" "}
          {progress
            ? t("home.residents.progress", { count: progress.total, done: progress.done, total: progress.total })
            : t("home.residents.doneToday", { count: resident.doneToday })}
        </>
      }
      trailing={<ChevronRight size={20} aria-hidden="true" className="text-text-muted" />}
    >
      <Link to={rowTarget(resident)} />
    </Row>
  );
}
