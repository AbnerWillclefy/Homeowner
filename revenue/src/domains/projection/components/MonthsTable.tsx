import { Card, Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@homeowner/bedrock";
import { Amount } from "@homeowner/bedrock/finance";
import { useHiddenProps } from "../../../shared/HideValues";
import { useI18n } from "../../../shared/i18n/I18nProvider";
import { monthLabel } from "../../../shared/month/month";
import type { ProjectionRow } from "../logic/projectionRow";

/**
 * One row per month, six columns, for a desktop width: the month, the balance it starts with, its income (marked
 * expected or received), what it pays by plan and the Month-end balance by plan and at the current pace (a dash
 * without one). Six columns fit from 1024px; the box still scrolls sideways at the largest text size (Bedrock's
 * `Table` wraps it in `overflow-x-auto`). The month cell holds a button stretched over the row: it is how the keyboard
 * and screen readers choose the month shown in the detail card.
 */
export function MonthsTable({ rows, from, selected, onSelect }: { rows: ProjectionRow[]; from: string; selected: string; onSelect: (month: string) => void }) {
  const { t, locale } = useI18n();
  const hidden = useHiddenProps();
  const cell = (cents: number | null, mark?: string, negative?: boolean) => (
    <TableCell align="end">
      {cents === null ? <><span aria-hidden>—</span><span className="sr-only">{t("projection.none")}</span></> : <Amount cents={cents} size="sm" locale={locale} className={negative && cents < 0 ? "text-danger" : undefined} {...hidden} />}
      {cents !== null && mark && <span className="caption ms-2 font-semibold">{mark}</span>}
    </TableCell>
  );

  return (
    <Card role="region" aria-labelledby="projection-months" className="min-w-0 gap-4 desktop:col-span-12">
      <h2 id="projection-months" className="section-title">{t("projection.heading")}</h2>
      <Table>
        <TableCaption className="sr-only">{t("projection.heading")}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>{t("month.select")}</TableHead>
            <TableHead align="end">{t("projection.colStart")}</TableHead>
            <TableHead align="end">{t("projection.colIncome")}</TableHead>
            <TableHead align="end">{t("projection.colPay")}</TableHead>
            <TableHead align="end">{t("projection.colEndPlan")}</TableHead>
            <TableHead align="end">{t("projection.colEndPace")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.month} className={r.month === selected ? "bg-surface-hover" : undefined}>
              <TableHead scope="row" className="py-0 text-text">
                <button type="button" aria-pressed={r.month === selected} onClick={() => onSelect(r.month)} className="body-strong min-h-11 text-left outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-focus">
                  {monthLabel(r.month, locale)}
                  {r.month === from && <span className="sr-only"> ({t("projection.thisMonth")})</span>}
                </button>
              </TableHead>
              {cell(r.startCents)}
              {cell(r.incomeCents, t(r.incomeReceived ? "projection.received" : "projection.expected"))}
              {cell(r.toPayCents)}
              {cell(r.endCents, undefined, true)}
              {cell(r.paceEndCents, undefined, true)}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <p className="caption text-text-muted">{t("projection.footnote")}</p>
    </Card>
  );
}
