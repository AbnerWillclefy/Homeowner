import { Row } from "@homeowner/bedrock";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, ListChecks } from "lucide-react";
import { Link } from "react-router";
import { CHORES_PATH } from "../../../app/logic/routes";
import { useI18n } from "../../../shared/i18n";
import { RowTile } from "../../../shared/ui/RowTile";
import { choresQuery } from "../api/queries";

/** The "Afazeres" Row of the Home tab's Lar list: it opens the Chores tab and says how many there are. The count waits for the list (a failed read leaves it out). */
export function ChoresRow() {
  const { t } = useI18n();
  const count = useQuery(choresQuery).data?.length;
  return (
    <Row
      asChild
      className="my-0"
      leading={<RowTile icon={ListChecks} />}
      title={t("home.chores.row")}
      caption={count === undefined ? undefined : t("home.chores.count", { count })}
      trailing={<ChevronRight size={20} aria-hidden="true" className="text-text-muted" />}
    >
      <Link to={CHORES_PATH} />
    </Row>
  );
}
