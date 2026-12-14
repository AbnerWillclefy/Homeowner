import { Button, EmptyState, Skeleton } from "@homeowner/bedrock";
import { LineChart } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { useI18n } from "../../shared/i18n/I18nProvider";
import { PageHeader } from "../../shared/PageHeader";
import { useMediaQuery } from "../../shared/useMediaQuery";
import { MonthDetail } from "./components/MonthDetail";
import { MonthsList } from "./components/MonthsList";
import { MonthsTable } from "./components/MonthsTable";
import { FarLimits } from "./components/FarLimits";
import { PlansInProgress } from "./components/PlansInProgress";
import { ProjectionChart } from "./components/ProjectionChart";
import { useProjection } from "./hooks/useProjection";
import { farLimits } from "./logic/farLimits";
import { plansInProgress } from "./logic/plansInProgress";
import { shortfall } from "./logic/shortfall";
import { projectionRow, type Series, seriesCents } from "./logic/projectionRow";
import { BODY_GRID } from "../../shared/grid";

// Duplicates --bp-desktop in Bedrock's tokens.css: matchMedia cannot read custom properties.
const DESKTOP = "(min-width: 1024px)";

/**
 * "Projeção" at `/projection`: the Month-end balance of each of the next twelve months, by the plan or at the current
 * pace (one at a time), the chosen month's chain, all twelve months (a table on a desktop, a list on a phone), the
 * Spending limits far from the Usual spending, then the Installment plans in progress. A month under zero is a minus sign
 * and "Falta", and its detail card ends with a warning that says what is missing and, as the design draws it, what
 * could cover it (the previous month's Leftover, a lower saving). The chosen month and the series are local state (this month
 * and by plan at first), not `useMonthParam`, which refuses a future month. Monthly income is edited in Settings.
 */
export function ProjectionPage() {
  const { t } = useI18n();
  const desktop = useMediaQuery(DESKTOP);
  const { from, data, loading, failed, reload } = useProjection();
  const [chosen, setChosen] = useState<string | null>(null);
  const [series, setSeries] = useState<Series>("plan");
  const plans = data ? plansInProgress(data.months) : [];
  const rows = data ? data.months.map((m, i) => projectionRow(m, data.months[i - 1])) : [];
  const limits = data ? farLimits(data.limits) : [];
  const income = data?.monthlyIncomeCents ?? null;
  const selected = rows.find((r) => r.month === (chosen ?? from)) ?? rows[0];

  return (
    <section className="flex flex-col gap-6">
      <PageHeader title={t("nav.projection")} subtitle={t("projection.intro")} hideValues />

      {loading ? (
        <div role="status" className="flex flex-col gap-4">
          <span className="sr-only">{t("projection.loading")}</span>
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-20 w-full" />)}
        </div>
      ) : failed || !data || !selected ? (
        <EmptyState icon={LineChart} kind="no-results" title={t("projection.error.title")} message={t("projection.error.message")} action={{ label: t("projection.error.retry"), onClick: reload }} />
      ) : (
        <div className={BODY_GRID}>
          {income === null ? (
            <div className="flex flex-col items-start gap-3 desktop:col-span-12">
              <p>{t("projection.noIncome")}</p>
              <Button asChild>
                <Link to="/settings">{t("projection.incomeSet")}</Link>
              </Button>
            </div>
          ) : (
            <>
              <ProjectionChart months={rows.map((r) => r.month)} values={rows.map((r) => seriesCents(r, series) ?? 0)} series={series} onSeries={setSeries} selected={selected.month} onSelect={setChosen} desktop={desktop} />
              <MonthDetail row={selected} from={from} series={series} short={shortfall(data.months, selected.month, series)} />
            </>
          )}
          {desktop ? (
            <MonthsTable rows={rows} from={from} selected={selected.month} onSelect={setChosen} />
          ) : (
            <MonthsList rows={rows} from={from} series={series} selected={selected.month} onSelect={setChosen} />
          )}
          {limits.length > 0 && <FarLimits limits={limits} />}
          {plans.length > 0 && <PlansInProgress plans={plans} />}
        </div>
      )}
    </section>
  );
}
