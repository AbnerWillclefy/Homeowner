import { Button, Card } from "@homeowner/bedrock";
import { Amount } from "@homeowner/bedrock/finance";
import { Check, ChevronLeft } from "lucide-react";
import { useHiddenProps } from "../../../shared/HideValues";
import { useI18n } from "../../../shared/i18n/I18nProvider";
import { monthLabel } from "../../../shared/month/month";
import { useMonthParam } from "../../../shared/month/useMonthParam";
import { useCommitments } from "../../overview/hooks/useOverviewData";
import { heroView } from "../../overview/logic/hero";
import { daysInMonth } from "../../overview/logic/month";
import { useSources } from "../../sources/hooks/useSources";
import { StepActions } from "./StepFrame";

/** Step 4: what was set up, what the User can spend this month, what the first import does, and where to do the rest later. Finishing is the only way out that writes the flag. */
export function DoneStep({ onBack, onFinish }: { onBack(): void; onFinish(): void }) {
  const { t, locale } = useI18n();
  const hidden = useHiddenProps();
  const { data } = useSources();
  const { thisMonth } = useMonthParam();
  // The Overview's own query, so its cache is shared. A failed read shows nothing: never R$ 0.
  const commitments = useCommitments(thisMonth).data;
  const hero = commitments && heroView(commitments.month, commitments.monthlyIncomeCents, daysInMonth(thisMonth));
  const banks = data?.items.length ?? 0;

  return (
    <>
      <div className="flex flex-col items-center gap-4 pt-2 text-center">
        <span className="flex size-12 items-center justify-center rounded-full bg-positive-soft text-positive">
          <Check className="size-6" aria-hidden />
        </span>
        <h1 data-step-heading tabIndex={-1} className="page-title outline-none">{t("onboarding.done.title")}</h1>
        <p className="body">{banks > 0 ? t(banks === 1 ? "onboarding.done.banks.one" : "onboarding.done.banks.other", { n: banks }) : t("onboarding.done.noBanks")}</p>
        {data?.importing && <p role="status" className="body text-text-muted">{t("onboarding.done.importing")}</p>}
      </div>
      {hero?.kind === "left" && (
        <Card variant="compact" className="items-center text-center">
          <h2 className="card-label text-text-muted">{t("onboarding.done.spend", { month: monthLabel(thisMonth, locale) })}</h2>
          <Amount cents={hero.cents} size="md" locale={locale} {...hidden} />
          {data?.importing && <p className="caption text-text-muted">{t("onboarding.done.spendImporting")}</p>}
        </Card>
      )}
      {hero?.kind === "invite" && <p className="body text-center text-text-muted">{t("onboarding.done.noIncome")}</p>}
      <p className="body text-center text-text-muted">{t("onboarding.done.later")}</p>
      <StepActions back={<Button variant="ghost" icon={ChevronLeft} onClick={onBack}>{t("onboarding.back")}</Button>}>
        <Button size="lg" onClick={onFinish}>{t("onboarding.done.go")}</Button>
      </StepActions>
    </>
  );
}
