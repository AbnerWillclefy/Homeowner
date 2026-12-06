import { Card } from "@homeowner/bedrock";
import { Amount, CategoryIcon, ShareBar, type ShareBarSegment } from "@homeowner/bedrock/finance";
import { useHiddenProps } from "../../../shared/HideValues";
import { useI18n } from "../../../shared/i18n/I18nProvider";
import type { Spending } from "../../categories/api";
import { spendingKey, tagOf } from "../../categories/logic/categories";
import { categoryRows } from "../../categories/logic/rows";
import { CardHead } from "./CardHead";

const TOP = 3;

/** The phone's spending split: one bar of the top three categories and the rest, and a row for each of the three. The desktop keeps the donut. */
export function SpendingShare({ spending }: { spending: Spending }) {
  const { t, locale } = useI18n();
  const hidden = useHiddenProps();
  const rows = categoryRows(spending).filter((r) => r.spentCents > 0);
  const total = rows.reduce((n, r) => n + r.spentCents, 0);
  const top = rows.slice(0, TOP);
  const rest = total - top.reduce((n, r) => n + r.spentCents, 0);
  const percent = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 });
  const parts = [
    ...top.map((r) => ({ category: tagOf(r.category), name: t(spendingKey(r.category)), cents: r.spentCents })),
    ...(rest > 0 ? [{ category: "other" as const, name: t("overview.spending.rest"), cents: rest }] : []),
  ];
  // "Other" can be one of the top three as well as the rest: one segment per category, as the bar keys them.
  const shares = new Map<ShareBarSegment["category"], number>();
  for (const p of parts) shares.set(p.category, (shares.get(p.category) ?? 0) + p.cents / total);
  const segments: ShareBarSegment[] = [...shares].map(([category, share]) => ({ category, share }));
  const label = parts.map((p) => `${p.name} ${percent.format(p.cents / total)}`).join(", ");
  return (
    <Card variant="compact">
      <CardHead label={t("overview.spending.share")} to="/categories" name={t("nav.categories")} />
      {total === 0 ? (
        <p className="text-text-muted">{t("overview.pace.empty")}</p>
      ) : (
        <>
          <ShareBar segments={segments} label={label} />
          <ul className="flex flex-col gap-2">
            {top.map((r) => (
              <li key={r.category} className="flex items-center justify-between gap-2">
                <span className="body inline-flex min-w-0 items-center gap-2">
                  <CategoryIcon category={tagOf(r.category)} size="sm" />
                  {t(spendingKey(r.category))}
                </span>
                <Amount cents={r.spentCents} size="sm" locale={locale} {...hidden} />
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}
