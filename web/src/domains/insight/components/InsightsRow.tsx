import { Row } from "@homeowner/bedrock";
import { ChevronRight, Sparkles } from "lucide-react";
import { Link } from "react-router";
import { ME_INSIGHTS_ROW_ID } from "../../../app/logic/meRows";
import { ME_INSIGHTS_PATH } from "../../../app/logic/routes";
import { useI18n } from "../../../shared/i18n";
import { RowTile } from "../../../shared/ui/RowTile";

/** Me's "Resumos da semana" row: it opens the history page, and Back returns focus here (`ME_INSIGHTS_ROW_ID`). */
export function InsightsRow() {
  const { t } = useI18n();
  return (
    <Row
      asChild
      className="my-0"
      leading={<RowTile icon={Sparkles} />}
      title={t("me.insights.title")}
      caption={t("me.insights.caption")}
      trailing={<ChevronRight size={20} aria-hidden="true" className="text-text-muted" />}
    >
      <Link id={ME_INSIGHTS_ROW_ID} to={ME_INSIGHTS_PATH} />
    </Row>
  );
}
