import { Banner, Button } from "@homeowner/bedrock";
import { MoneyInput } from "@homeowner/bedrock/finance";
import { ChevronLeft } from "lucide-react";
import { useState } from "react";
import { useI18n } from "../../../shared/i18n/I18nProvider";
import { useSavings } from "../../goals/hooks/useSavings";
import { DEFAULT_SHARE, contributionOf, goalFieldErrorKey } from "../../goals/logic/savings";
import { useIncome } from "../../settings/hooks/useFinanceSettings";
import { readIncome } from "../../settings/logic/income";
import { StepActions, StepHeading } from "./StepFrame";

/**
 * Step 3: Monthly income, with what it turns on, and the monthly saving. Same checks and writes as Settings; a failed save keeps what was typed.
 * The saving starts empty (or as saved) and an empty one from the start writes nothing: no amount is ever committed for the User.
 */
export function IncomeStep({ onBack, onNext, onSkip }: { onBack(): void; onNext(): void; onSkip(): void }) {
  const { t, locale } = useI18n();
  const { income, save } = useIncome();
  const savings = useSavings();
  const [typed, setTyped] = useState<{ cents: number | null } | null>(null);
  const [typedSaving, setTypedSaving] = useState<{ cents: number | null } | null>(null);
  const [savingProblem, setSavingProblem] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);

  const savingValue = typedSaving ? typedSaving.cents : (savings.data?.contributionBaseCents ?? null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setFailed(false);
    const read = readIncome(typed ? typed.cents : (income ?? null));
    if ("problem" in read) return setProblem(t(`settings.income.${read.problem}`));
    setProblem(null);
    const share = savings.data?.reserveSharePercent ?? DEFAULT_SHARE;
    const contribution = savingValue === null ? null : contributionOf({ cents: savingValue, share: String(share) });
    if (contribution && !contribution.ok) return setSavingProblem(t(goalFieldErrorKey("baseCents", "invalid")));
    setSavingProblem(null);
    // Emptying a saved saving clears it, as Settings does, so the hint's "nothing is set aside" is true.
    const cleared = typedSaving?.cents === null && savings.data?.contributionBaseCents != null;
    setSaving(true);
    // Both writes are idempotent PUTs, so a retry after one failed sends both again.
    const ok = (await save(read.cents)) && (cleared ? (await savings.saveContribution(null)).kind === "ok" : !contribution || (await savings.saveContribution({ baseCents: contribution.baseCents, reserveSharePercent: contribution.reserveSharePercent })).kind === "ok");
    setSaving(false);
    if (ok) onNext();
    else setFailed(true);
  }

  return (
    <>
      <StepHeading title={t("onboarding.income.title")} why={t("onboarding.income.why")} />
      <form id="onboarding-income" onSubmit={(e) => void submit(e)} noValidate className="flex flex-col gap-4">
        <MoneyInput label={t("settings.income.field")} hint={t("onboarding.income.hint")} value={typed ? typed.cents : (income ?? null)} onValueChange={(cents) => setTyped({ cents })} error={problem ?? undefined} locale={locale} />
        <MoneyInput
          label={t("onboarding.saving.label")}
          hint={t(savingValue === null ? "onboarding.saving.empty" : "onboarding.saving.hint")}
          value={savingValue}
          onValueChange={(cents) => setTypedSaving({ cents })}
          error={savingProblem ?? undefined}
          locale={locale}
        />
        {failed && <Banner tone="danger">{t("settings.plan.failed")}</Banner>}
      </form>
      <StepActions back={<Button variant="ghost" icon={ChevronLeft} onClick={onBack}>{t("onboarding.back")}</Button>}>
        <Button variant="ghost" onClick={onSkip}>{t("onboarding.skip")}</Button>
        <Button size="lg" type="submit" form="onboarding-income" loading={saving}>{t("onboarding.income.save")}</Button>
      </StepActions>
    </>
  );
}
