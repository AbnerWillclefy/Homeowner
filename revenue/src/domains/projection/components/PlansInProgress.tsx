import { Card, List } from "@homeowner/bedrock";
import { CategoryIcon, ListRow } from "@homeowner/bedrock/finance";
import { useHiddenProps } from "../../../shared/HideValues";
import { useI18n } from "../../../shared/i18n/I18nProvider";
import { monthLabel } from "../../../shared/month/month";
import type { Plan } from "../logic/plansInProgress";

/** The Installment plans still running, with the next part and when it ends (possibly past the twelve months shown). The icon is neutral: a plan line has no Spending Category. */
export function PlansInProgress({ plans }: { plans: Plan[] }) {
  const { t, locale } = useI18n();
  const hidden = useHiddenProps();
  return (
    <Card variant="compact" role="region" aria-labelledby="projection-plans" className="desktop:col-span-6 desktop:p-6">
      <h2 id="projection-plans" className="card-label text-text-muted">{t("projection.plans")}</h2>
      <List className="overflow-visible rounded-none border-0 bg-transparent">
        {plans.map((p) => (
          // A line has no plan id, so a plan is its name and total.
          <li key={`${p.name}/${p.total}`}>
            <ListRow leading={<CategoryIcon category="other" />} title={p.name} subtitle={t("projection.plan", { n: p.next, m: p.total, month: monthLabel(p.last, locale) })} cents={p.amountCents} locale={locale} {...hidden} />
          </li>
        ))}
      </List>
    </Card>
  );
}
