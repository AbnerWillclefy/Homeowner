import { Banner, Dialog, EmptyState, Skeleton } from "@homeowner/bedrock";
import { Plus, Target } from "lucide-react";
import { useState } from "react";
import { useI18n } from "../../shared/i18n/I18nProvider";
import { PageHeader } from "../../shared/PageHeader";
import type { Investment, SavingsGoal } from "./api";
import { ContributionCard } from "./components/ContributionCard";
import { GoalFormSheet } from "./components/GoalFormSheet";
import { GoalsList } from "./components/GoalsList";
import { LeftoverCard } from "./components/LeftoverCard";
import { ReserveCard } from "./components/ReserveCard";
import { useMoney } from "./hooks/useMoney";
import { useSavings } from "./hooks/useSavings";
import { BODY_GRID } from "../../shared/grid";

type Open = { goal: SavingsGoal | null } | null;

/** "Objetivos" at `/goals`: the Monthly contribution and its leftover, the Emergency reserve target and the Goals (whose order decides who is served first) as cards. The Investments that fill them are on Fontes. */
export function GoalsPage() {
  const { t } = useI18n();
  const money = useMoney();
  const { data, loading, failed, reload, saveReserve, saveContribution, saveGoal, removeGoal, reorder } = useSavings();
  const [form, setForm] = useState<Open>(null);
  const [deleting, setDeleting] = useState<SavingsGoal | null>(null);
  const [deleteFailed, setDeleteFailed] = useState(false);

  const serving = (serves: Investment["serves"]) => data?.investments.filter((i) => i.serves === serves).map((i) => i.name) ?? [];

  return (
    <section className="flex flex-col gap-6">
      <PageHeader
        title={t("nav.goals")}
        subtitle={data?.contributionBaseCents ? t("goals.subtitle", { amount: money(data.contributionBaseCents) }) : undefined}
        hideValues
        action={{ label: t("goals.form.addTitle"), icon: Plus, onClick: () => setForm({ goal: null }) }}
      />

      {deleteFailed && <Banner tone="danger">{t("goals.failed")}</Banner>}

      {loading ? (
        <div role="status" className="flex flex-col gap-4">
          <span className="sr-only">{t("goals.loading")}</span>
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-24 w-full" />)}
        </div>
      ) : failed || !data ? (
        <EmptyState icon={Target} kind="no-results" title={t("goals.error.title")} message={t("goals.error.message")} action={{ label: t("goals.error.retry"), onClick: reload }} />
      ) : (
        <>
          <div className={BODY_GRID}>
            <ContributionCard savings={data} save={saveContribution} className={data.leftover ? "desktop:col-span-8" : "desktop:col-span-12"} />
            {data.leftover && <LeftoverCard leftover={data.leftover} className="desktop:col-span-4" />}
            <ReserveCard savings={data} save={saveReserve} where={serving("reserve")} className="desktop:col-span-4" />
            <GoalsList goals={data.goals} where={serving("goals")} reorder={reorder} onEdit={(goal) => setForm({ goal })} onDelete={(goal) => { setDeleteFailed(false); setDeleting(goal); }} />
            {data.goals.length === 0 && <div className="desktop:col-span-8"><EmptyState icon={Target} title={t("goals.empty.title")} message={t("goals.empty.message")} /></div>}
          </div>
        </>
      )}

      {form && <GoalFormSheet key={form.goal?.id ?? "new"} goal={form.goal} save={(input) => saveGoal(form.goal?.id ?? null, input)} onClose={() => setForm(null)} />}
      {deleting && (
        <Dialog
          open
          onOpenChange={(open) => !open && setDeleting(null)}
          title={t("goals.delete.title")}
          description={t("goals.delete.body", { name: deleting.name })}
          cancelLabel={t("goals.form.cancel")}
          confirmLabel={t("goals.delete")}
          onConfirm={() => void removeGoal(deleting.id).then((r) => setDeleteFailed(r.kind === "failed"))}
        />
      )}
    </section>
  );
}
