import { Card, CardLabel, List, Row } from "@homeowner/bedrock";
import { CategoryIcon } from "@homeowner/bedrock/finance";
import { useI18n } from "../../../shared/i18n/I18nProvider";
import { SPENDING_CATEGORIES, type SpendingCategory } from "../../overview/logic/spendingCategories";
import type { Commitments } from "../../overview/api/api";
import { useMoney } from "../hooks/useMoney";
import { categoryName } from "../logic/labels";

const tagOf = (category: string) => ((SPENDING_CATEGORIES as readonly string[]).includes(category) ? (category as SpendingCategory).replace("_", "-") : "other") as Parameters<typeof CategoryIcon>[0]["category"];

/** The Spending limits far from the category's Usual spending, with both figures: why the two states differ. The caller leaves the card out when there is none. */
export function FarLimits({ limits }: { limits: Commitments["limits"] }) {
  const { t } = useI18n();
  const money = useMoney();
  return (
    <Card variant="compact" role="region" aria-labelledby="projection-limits" className="min-w-0 desktop:col-span-6">
      <CardLabel id="projection-limits">{t("projection.limits")}</CardLabel>
      <List>
        {limits.map((l) => (
          // The caption wraps instead of truncating: pt-BR figures are long (revenue/CLAUDE.md).
          <Row key={l.category} leading={<CategoryIcon category={tagOf(l.category)} />} title={categoryName(t, l.category)} caption={<span className="whitespace-normal">{t("projection.limitMeta", { limit: money(l.limitCents), usual: money(l.usualCents) })}</span>} />
        ))}
      </List>
    </Card>
  );
}
