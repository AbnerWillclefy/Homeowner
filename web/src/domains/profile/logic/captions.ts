import type { Locale, MessageKey } from "../../../shared/i18n";
import type { Baseline, Preference } from "../api/api";
import { BASELINE_LEVELS, levelLabelKey, pointsToLevel, type BaselineLevel } from "./baselineLevels";
import { categoryLabel, labelText } from "./labels";
import { DISPLAY_WEEKDAYS, weekdayPluralKey } from "./weekdays";

type T = (key: MessageKey, params?: Record<string, string | number>) => string;

// Built on every call: a language switch must change the list's words at once.
const list = (locale: Locale, items: string[]) => new Intl.ListFormat(locale, { style: "long", type: "conjunction" }).format(items);

/**
 * Me's Baseline row, one line: "Normal every day", "Low on Fridays and Sundays" (one level that differs from the
 * most common one), "Varies by day" (more than one differing level), or the count of days still unset, which
 * wins over the others.
 */
export function baselineCaption(baseline: Baseline, t: T, locale: Locale): string {
  const days = DISPLAY_WEEKDAYS.map((day) => ({ day, level: pointsToLevel(baseline[day]) }));
  const unset = days.filter((d) => d.level === null).length;
  if (unset > 0) return t("me.baseline.unset", { count: unset });

  const count = (level: BaselineLevel) => days.filter((d) => d.level === level).length;
  // On a tie the lower level is the usual one; the caption then reads "Varies" anyway unless only one level differs.
  const usual = BASELINE_LEVELS.reduce((best, level) => (count(level) > count(best) ? level : best));
  const others = days.filter((d) => d.level !== usual);
  if (others.length === 0) return t("me.baseline.everyDay", { level: t(levelLabelKey(usual)) });
  const differing = new Set(others.map((d) => d.level));
  if (differing.size > 1) return t("me.baseline.varies");
  const level = others[0]!.level!;
  return t("me.baseline.onDays", { level: t(levelLabelKey(level)), days: list(locale, others.map((d) => t(weekdayPluralKey(d.day)))) });
}

/**
 * Me's Preferences row, one line: the liked Categories, else the disliked ones, else "None yet". Past two names
 * the rest are counted so the row stays on one line. Categories come in the order of `categories`, then any
 * stored Preference on an id the list lacks.
 */
export function preferenceCaption(preferences: Readonly<Record<string, Preference>>, categories: readonly string[], t: T, locale: Locale): string {
  const ids = [...categories, ...Object.keys(preferences).filter((id) => !categories.includes(id))];
  const named = (wanted: Preference) => ids.filter((id) => preferences[id] === wanted).map((id) => labelText(t, categoryLabel(id)));
  const liked = named("like");
  const names = liked.length > 0 ? liked : named("dislike");
  if (names.length === 0) return t("me.preferences.none");
  const shown = names.length > 2 ? [...names.slice(0, 2), t("me.preferences.more", { count: names.length - 2 })] : names;
  return t(liked.length > 0 ? "me.preferences.likes" : "me.preferences.dislikes", { list: list(locale, shown) });
}
