import { Choice, ChoiceGroup } from "@homeowner/bedrock";
import { EnergyBars } from "@homeowner/bedrock/home";
import { useI18n, type MessageKey } from "../../../shared/i18n";
import type { Baseline } from "../api/api";
import { commonLevel } from "../logic/commonLevel";
import { BASELINE_LEVELS, levelLabelKey, levelToPoints, type BaselineLevel } from "../logic/baselineLevels";

const BARS = { low: 2, normal: 3, high: 4 } as const;
const HINT_KEY: Record<BaselineLevel, MessageKey> = {
  low: "onboarding.baseline.hint.low",
  normal: "onboarding.baseline.hint.normal",
  high: "onboarding.baseline.hint.high",
};

/** One question, one answer for the whole week: Baixa, Normal or Alta, with its bars. Checked only when all seven days agree. */
export function BaselineChoice({ baseline, onPick }: { baseline: Baseline; onPick(points: number): void }) {
  const { t } = useI18n();
  return (
    <ChoiceGroup label={t("onboarding.baseline.choice")} value={commonLevel(baseline) ?? undefined} onValueChange={(level) => onPick(levelToPoints(level as BaselineLevel))}>
      {BASELINE_LEVELS.map((level) => (
        <Choice key={level} value={level} label={t(levelLabelKey(level))} hint={t(HINT_KEY[level])} leading={<EnergyBars level={BARS[level]} />} />
      ))}
    </ChoiceGroup>
  );
}
