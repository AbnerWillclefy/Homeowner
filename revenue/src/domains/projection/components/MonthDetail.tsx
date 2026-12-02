import { Badge, Card, CardHeader, CardLabel, DescriptionList, type DescriptionListItem } from "@homeowner/bedrock";
import { Amount } from "@homeowner/bedrock/finance";
import { useHiddenProps } from "../../../shared/HideValues";
import { useI18n } from "../../../shared/i18n/I18nProvider";
import { monthLabel } from "../../../shared/month/month";
import { type ProjectionRow, type Series, seriesCents } from "../logic/projectionRow";

/**
 * The chosen month's Month-end balance chain, line by line: the balance it starts with, plus the income still to come
 * (a received income is already inside the start, so it is a line without a sign), less what the month still pays, is
 * the shown series' balance, the big figure; a negative one says "Falta" in words. In the current month a second list
 * bridges the shown Leftover to that balance: the Leftover, plus the card bills due later, plus what the bank already
 * held before the month (carried in, signed when negative). A month without a balance shows dashes.
 */
export function MonthDetail({ row, from, series }: { row: ProjectionRow; from: string; series: Series }) {
  const { t, locale } = useI18n();
  const hidden = useHiddenProps();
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
      {row.month === from && row.carriedInCents !== null && row.dueLaterCents !== null && (
        <>
          <CardLabel>{t("projection.bridge")}</CardLabel>
          <DescriptionList items={bridge} />
        </>
      )}
    </Card>
  );
}
