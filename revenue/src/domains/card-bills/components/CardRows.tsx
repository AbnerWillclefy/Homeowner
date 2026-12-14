import { Badge, Button, Card, List } from "@homeowner/bedrock";
import { CategoryIcon, ListRow } from "@homeowner/bedrock/finance";
import { Link } from "react-router";
import { useHiddenProps } from "../../../shared/HideValues";
import { useI18n } from "../../../shared/i18n/I18nProvider";
import { formatDay } from "../../../shared/month/month";
import { SPENDING_CATEGORIES, spendingKey, tagOf, type SpendingCategory } from "../../transactions/logic/categories";
import type { CardTransaction } from "../api";

const categoryOf = (id: string | null): SpendingCategory | null => SPENDING_CATEGORIES.find((c) => c === id) ?? null;

/** "Nesta fatura": the Transactions that make up the bill, one row each (the phone shows the first `limit` and a link to all); an installment carries its "3/10" tag. */
export function CardRows({ rows, caption, limit, moreHref, desktop }: { desktop: boolean; rows: CardTransaction[] | null; caption: string; /** Rows shown before the link; all when absent. */ limit?: number; /** Where the link to every row goes. */ moreHref?: string }) {
  const { t, locale } = useI18n();
  const hiddenProps = useHiddenProps();
  return (
    <Card variant={desktop ? "default" : "compact"}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className={desktop ? "section-title" : "card-label text-text-muted"}>{t("cardBills.rows.title")}</h2>
        {rows && <span className={desktop ? "body text-text-muted" : "caption text-text-muted"}>{t(rows.length === 1 ? "cardBills.rows.count.one" : "cardBills.rows.count.many", { count: rows.length })}</span>}
      </div>
      {rows === null ? (
        <p className="caption text-text-muted">{t("cardBills.rows.failed")}</p>
      ) : rows.length === 0 ? (
        <p className="caption text-text-muted">{t("cardBills.rows.none")}</p>
      ) : (
        <List aria-label={caption} className="overflow-visible rounded-none border-0 bg-transparent">
          {rows.slice(0, limit).map((r) => {
            const category = categoryOf(r.spendingCategory);
            return (
              <li key={r.id}>
                <ListRow
                  leading={<CategoryIcon category={tagOf(category)} />}
                  title={r.description}
                  subtitle={[t(spendingKey(category ?? "other")), formatDay(r.postedOn, locale)].join(" · ")}
                  cents={r.amountCents}
                  end={r.installment && <Badge tone="neutral">{r.installment.number}/{r.installment.total}</Badge>}
                  locale={locale}
                  {...hiddenProps}
                />
              </li>
            );
          })}
        </List>
      )}
      {rows && limit !== undefined && moreHref && rows.length > limit && (
        <Button asChild variant="ghost" className="w-full"><Link to={moreHref}>{t("cardBills.rows.more", { count: rows.length })}</Link></Button>
      )}
    </Card>
  );
}
