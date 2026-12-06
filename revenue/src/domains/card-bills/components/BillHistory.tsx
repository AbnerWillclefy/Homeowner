import { Button, Card, CardLabel, ChartContainer, DescriptionList, Skeleton } from "@homeowner/bedrock";
import { Amount, formatAmount } from "@homeowner/bedrock/finance";
import { Bar, BarChart, Cell, CartesianGrid, XAxis } from "recharts";
import { useHiddenProps, useHideValues } from "../../../shared/HideValues";
import { useI18n } from "../../../shared/i18n/I18nProvider";
import { monthShort } from "../../../shared/month/month";
import type { PastBills } from "../api";

interface Props {
  history: PastBills | undefined;
  loading: boolean;
  failed: boolean;
  reload(): void;
  /** `YYYY-MM`, the month on screen: the bar of the bill due in it, as the backend counts a month's bill, is the highlighted one. */
  month: string;
  /** The selected month's bill, drawn as the last bar when no closed bill is in that month yet. */
  currentCents: number;
  /** Phone: the compact card. */
  desktop: boolean;
}

/**
 * "Últimas faturas": the closed bills as bars and their average, the selected month's bill the highlighted last bar
 * (appended while it is still open, since the API sends closed bills only). The chart prints no money (no axis, no tooltip),
 * so hiding values needs nothing more; the table for screen readers is made of Amounts that follow the toggle.
 */
export function BillHistory({ history, loading, failed, reload, month, currentCents, desktop }: Props) {
  const { t, locale } = useI18n();
  const hiddenProps = useHiddenProps();
  const { hidden } = useHideValues();
  const bills = history?.bills ?? [];
  const data = bills.map((b) => ({ label: monthShort(b.closesOn.slice(0, 7), locale), cents: b.totalCents, current: b.dueOn.startsWith(month) }));
  // Only the selected month's bar is highlighted: when no closed bill is in it, its bill follows the closed ones.
  if (bills.length > 0 && month > bills.at(-1)!.dueOn.slice(0, 7) && !data.some((d) => d.current)) data.push({ label: monthShort(month, locale), cents: currentCents, current: true });
  const first = data[0]?.label;
  const last = data.at(-1)?.label;
  const average = history?.averageCents ?? null;
  const highlighted = data.find((d) => d.current)?.label ?? "";
  const label = first && last ? `${t("cardBills.history.label", { from: first, to: last })}, ${t("cardBills.history.highlight", { month: highlighted })}${hidden || average === null ? "" : `, ${t("cardBills.history.average", { count: bills.length })} ${formatAmount(average, { locale })}`}` : "";
  return (
    <Card variant={desktop ? "default" : "compact"}>
      <CardLabel>{t("cardBills.history.title")}</CardLabel>
      {loading ? (
        <div role="status"><span className="sr-only">{t("cardBills.history.loading")}</span><Skeleton className="h-40 w-full" /></div>
      ) : failed || !history ? (
        <div className="flex flex-col items-start gap-2">
          <p className="caption text-text-muted">{t("cardBills.history.failed")}</p>
          <Button variant="secondary" onClick={reload}>{t("bills.error.retry")}</Button>
        </div>
      ) : data.length === 0 ? (
        <p className="caption text-text-muted">{t("cardBills.history.none")}</p>
      ) : (
        <>
          <ChartContainer
            label={label}
            alternative={
              <table>
                <tbody>
                  {data.map((d) => (
                    <tr key={d.label}><th>{d.label}</th><td><Amount cents={d.cents} size="sm" locale={locale} {...hiddenProps} /></td></tr>
                  ))}
                </tbody>
              </table>
            }
          >
            <BarChart accessibilityLayer={false} data={data} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
              <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
              <XAxis dataKey="label" tickLine={false} axisLine={false} />
              <Bar dataKey="cents" radius={[4, 4, 4, 4]} isAnimationActive={false}>
                {data.map((d) => <Cell key={d.label} fill={d.current ? "var(--text)" : "var(--chart-bar)"} />)}
              </Bar>
            </BarChart>
          </ChartContainer>
          {average !== null && (
            <DescriptionList items={[{ label: t("cardBills.history.average", { count: bills.length }), value: <Amount cents={average} size="sm" locale={locale} {...hiddenProps} /> }]} />
          )}
        </>
      )}
    </Card>
  );
}
