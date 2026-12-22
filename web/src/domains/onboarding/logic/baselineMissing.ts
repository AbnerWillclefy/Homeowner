import type { MessageKey } from "../../../shared/i18n";
import { WEEKDAYS, type Baseline } from "../../profile/api/api";

/** What to ask for when a day has no level, or null when all seven have one. 0 is a level; only an unset day is missing. */
export function baselineMissingKey(baseline: Baseline): MessageKey | null {
  const missing = WEEKDAYS.filter((day) => baseline[day] === null).length;
  if (missing === 0) return null;
  return missing === WEEKDAYS.length ? "onboarding.baseline.incomplete" : "onboarding.baseline.daysMissing";
}
