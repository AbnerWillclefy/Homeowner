import { Card, CardLabel, List } from "@homeowner/bedrock";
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
    <Card variant="compact" role="region" aria-labelledby="projection-limits" className="min-w-0 self-start desktop:col-span-6 desktop:p-6">
      <CardLabel id="projection-limits">{t("projection.limits")}</CardLabel>
      <List className="overflow-visible rounded-none border-0 bg-transparent">
        {limits.map((l) => (
          // Not ListRow: it always draws an amount, and the artboard's rows have none. The meta wraps instead of truncating: pt-BR figures are long (revenue/CLAUDE.md).
          <li key={l.category} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-4 py-2">
            <CategoryIcon category={tagOf(l.category)} />
            <span className="flex min-w-0 flex-col">
              <span className="body-strong">{categoryName(t, l.category)}</span>
              <span className="caption text-text-muted">{t("projection.limitMeta", { limit: money(l.limitCents), usual: money(l.usualCents) })}</span>
            </span>
          </li>
        ))}
      </List>
    </Card>
  );
}
