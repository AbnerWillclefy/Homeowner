import { WEEKDAYS, type Baseline } from "../api/api";
import { pointsToLevel, type BaselineLevel } from "./baselineLevels";

/** The level all seven days map to, or null when a day is unset or the days differ. */
export function commonLevel(baseline: Baseline): BaselineLevel | null {
  const levels = WEEKDAYS.map((day) => pointsToLevel(baseline[day]));
  const first = levels[0];
  return first && levels.every((level) => level === first) ? first : null;
}
