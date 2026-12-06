import { Badge, Banner, Card, CardHeader, CardLabel, DescriptionList, type DescriptionListItem } from "@homeowner/bedrock";
import { Amount } from "@homeowner/bedrock/finance";
import { useHiddenProps } from "../../../shared/HideValues";
import { useI18n } from "../../../shared/i18n/I18nProvider";
import { monthLabel } from "../../../shared/month/month";
import { useMoney } from "../hooks/useMoney";
import { categoryName } from "../logic/labels";
import { type ProjectionRow, type Series, seriesCents } from "../logic/projectionRow";
import { paceGaps, type Shortfall } from "../logic/shortfall";

/**
 * The chosen month's Month-end balance chain, line by line: the balance it starts with, plus the income still to come
 * (a received income is already inside the start, so it is a line without a sign), less what the month still pays, is
 * the shown series' balance, the big figure; a negative one says "Falta" in words. In the current month a second list
 * bridges the shown Leftover to that balance: the Leftover, plus the card bills due later, plus what the bank already
 * held before the month (carried in, signed when negative). At the current pace a third list says why that Leftover
 * differs from the plan's: one line per category over its plan, and what the others under it give back. A month
 * without a balance shows dashes; a month ending short ends with a warning Banner saying what is missing.
 */
export function MonthDetail({ row, from, series, short }: { row: ProjectionRow; from: string; series: Series; short: Shortfall | null }) {
  const { t, locale } = useI18n();
  const hidden = useHiddenProps();
  const money = useMoney();
  const shown = seriesCents(row, series);
  const amount = (cents: number | null) => (cents === null ? <><span aria-hidden>—</span><span className="sr-only">{t("projection.none")}</span></> : <Amount cents={cents} size="sm" locale={locale} {...hidden} />);
  const signed = (label: string, cents: number | null): DescriptionListItem => ({ label: `${cents !== null && cents < 0 ? "−" : "+"} ${label}`, value: amount(cents === null ? null : Math.abs(cents)) });
  const income = (
    <>
      {amount(row.incomeCents)}
      <span className="caption ms-2 font-semibold">{t(row.incomeReceived ? "projection.received" : "projection.expected")}</span>
    </>
  );
  const items: DescriptionListItem[] = [
    { label: t("projection.start"), value: amount(series === "pace" ? row.paceStartCents : row.startCents) },
    row.incomeReceived ? { label: t("projection.incomeReceived"), value: income } : { label: `+ ${t("projection.income")}`, value: income },
    { label: `− ${t("projection.toPay")}`, value: amount(series === "pace" ? row.paceToPayCents : row.toPayCents) },
    { label: t("projection.end"), value: amount(shown), total: true },
  ];
  const leftover = series === "pace" ? row.paceLeftoverCents : row.leftoverCents;
  const bridge: DescriptionListItem[] = [
    { label: t(series === "pace" ? "projection.paceLeftover" : "projection.leftoverPlan"), value: amount(leftover) },
    { label: `+ ${t("projection.dueLater")}`, value: amount(row.dueLaterCents) },
    signed(t("projection.carriedIn"), row.carriedInCents),
    { label: t("projection.end"), value: amount(shown), total: true },
  ];

  const { over, backCents } = paceGaps(row.planned);
  const gaps: DescriptionListItem[] =
    series === "pace" && over.length > 0 && row.leftoverCents !== null && row.paceLeftoverCents !== null
      ? [
          { label: t("projection.leftoverPlan"), value: amount(row.leftoverCents) },
          ...over.map((g) => ({ label: `− ${t("projection.overPlan", { category: categoryName(t, g.category) })}`, value: amount(g.cents) })),
          ...(backCents > 0 ? [{ label: `+ ${t("projection.underPlan")}`, value: amount(backCents) }] : []),
          { label: t("projection.paceLeftover"), value: amount(row.paceLeftoverCents), total: true },
        ]
      : [];
  const why = short && short.newBills.length > 0 ? `${t("projection.short.new", { month: monthLabel(row.month, locale), bills: short.newBills.map((b) => `${b.name} ${money(b.cents)}`).join(", ") })} ` : "";
  const fix = short && (short.fromPrevious && short.fromSaving ? "projection.short.both" : short.fromPrevious ? "projection.short.prev" : short.fromSaving ? "projection.short.saving" : "projection.short.only");

  return (
    <Card variant="compact" role="region" aria-labelledby="projection-month" className="min-w-0 desktop:col-span-4 desktop:p-6">
      <CardHeader className="flex-row items-center justify-between gap-2">
        <CardLabel id="projection-month">{monthLabel(row.month, locale)}</CardLabel>
        {shown !== null && shown < 0 && <Badge tone="danger">{t("plan.projection.badge")}</Badge>}
      </CardHeader>
      <div className="flex flex-col gap-1">
        {shown === null ? <span className="body-strong">{amount(null)}</span> : <Amount cents={shown} size="lg" locale={locale} {...hidden} />}
        <span className="body text-text-muted">{t(series === "pace" ? "projection.end.pace" : "projection.end.plan")}</span>
      </div>
      <DescriptionList items={items} />
      {gaps.length > 0 && <DescriptionList items={gaps} />}
      {row.month === from && row.carriedInCents !== null && row.dueLaterCents !== null && (
        <>
          <CardLabel>{t("projection.bridge")}</CardLabel>
          <DescriptionList items={bridge} />
        </>
      )}
      {short && fix && (
        <Banner tone="warning">
          {why}
          {t(fix, { amount: money(short.shortCents), prev: short.fromPrevious ? monthLabel(short.fromPrevious, locale) : "" })}
        </Banner>
      )}
    </Card>
  );
}
