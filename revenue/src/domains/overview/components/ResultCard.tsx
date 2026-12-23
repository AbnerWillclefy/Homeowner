import { Badge, Card, List } from "@homeowner/bedrock";
import { Amount, Swatch } from "@homeowner/bedrock/finance";
import { TrendingDown, TrendingUp } from "lucide-react";
import { useHiddenProps } from "../../../shared/HideValues";
import { useMediaQuery } from "../../../shared/useMediaQuery";
import { useI18n } from "../../../shared/i18n/I18nProvider";
import type { HistoryMonth } from "../api/api";
import { percentText, shortMonth } from "../logic/format";
import { addMonths } from "../logic/month";
import { resultChange, resultCents } from "../logic/result";
import { CardHead } from "./CardHead";

const EMPTY = { incomeCents: 0, spentCents: 0, savedCents: 0 };

/** The month's result and what it is made of, with its change against the whole month before. */
export function ResultCard({ history, month, current }: { history: HistoryMonth[]; month: string; current: boolean }) {
  const { t, locale } = useI18n();
  const hidden = useHiddenProps();
  const desktop = useMediaQuery("(min-width: 1024px)");
  const previousMonth = addMonths(month, -1);
  const now = history.find((m) => m.month === month) ?? { month, ...EMPTY };
  const change = resultChange(now, history.find((m) => m.month === previousMonth));
  const parts = [
    { key: "overview.result.income", cents: now.incomeCents, color: "positive" },
    { key: "overview.result.spent", cents: now.spentCents, color: "danger" },
    { key: "overview.result.saved", cents: now.savedCents, color: "brand" },
  ] as const;
  return (
    <Card variant={desktop ? "default" : "compact"}>
      {/* The phone draws "até hoje" in the heading and no link, as MobileOverview does. */}
      <CardHead
        label={t(!desktop && current ? "overview.result.headingToday" : "overview.result.heading")}
        {...(desktop ? { to: "/projection", name: t("nav.projection") } : {})}
      />
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-2">
        <Amount cents={resultCents(now)} size={desktop ? "lg" : "md"} locale={locale} {...hidden} />
        {current && desktop && <span className="body text-text-muted">{t("overview.result.untilToday")}</span>}
        {change !== null && (
          <Badge tone={change >= 0 ? "positive" : "warning"} icon={change >= 0 ? TrendingUp : TrendingDown}>
            {t("overview.result.vs", { percent: percentText(change, locale), month: shortMonth(previousMonth, locale) })}
          </Badge>
        )}
      </div>
      {desktop ? (
        <ul className="grid grid-cols-3 gap-4">
        {parts.map((p) => (
          <li key={p.key} className="flex items-center justify-between gap-2 py-2 desktop:flex-col desktop:items-start desktop:gap-1 desktop:py-0">
            <span className="caption inline-flex items-center gap-2 text-text-muted"><Swatch color={p.color} />{t(p.key)}</span>
            <Amount cents={p.cents} size="sm" locale={locale} {...hidden} />
          </li>
        ))}
        </ul>
      ) : (
        <List className="grid divide-y divide-border overflow-visible rounded-none border-0 bg-transparent">
        {parts.map((p) => (
          <li key={p.key} className="flex items-center justify-between gap-2 py-2 desktop:flex-col desktop:items-start desktop:gap-1 desktop:py-0">
            <span className="caption inline-flex items-center gap-2 text-text-muted"><Swatch color={p.color} />{t(p.key)}</span>
            <Amount cents={p.cents} size="sm" locale={locale} {...hidden} />
          </li>
        ))}
        </List>
      )}
    </Card>
  );
}
