import type { Preference, Profile } from "../api/api";
import { useI18n } from "../../../shared/i18n";
import { categoryLabel, labelText } from "../logic/labels";
import { likedAndDisliked, nextPreference } from "../logic/preferenceCycle";
import { preferenceCategories } from "../logic/preferenceCategories";
import { PreferenceChip } from "./PreferenceChip";

/** Every Category as a chip that cycles its Preference, and a line that says what is liked and disliked so far. */
export function PreferenceChips({
  profile,
  categories,
  onChange,
}: {
  profile: Profile;
  categories: readonly string[];
  onChange(category: string, preference: Preference): void;
}) {
  const { t, locale } = useI18n();
  const ids = preferenceCategories(categories);
  const { likes, dislikes } = likedAndDisliked(profile.preferences, ids);
  const list = new Intl.ListFormat(locale, { type: "conjunction" });
  const names = (selected: string[], empty: string) => (selected.length === 0 ? empty : list.format(selected.map((id) => labelText(t, categoryLabel(id)))));
  return (
    <>
      <div role="group" aria-label={t("onboarding.preferences.categories")} className="flex flex-wrap gap-2">
        {ids.map((id) => {
          const current = profile.preferences[id] ?? "neutral";
          return (
            <PreferenceChip key={id} id={id} name={labelText(t, categoryLabel(id))} preference={current} onTap={() => onChange(id, nextPreference(current))} />
          );
        })}
      </div>
      <p aria-live="polite" className="caption my-0 text-text-muted">
        {t("onboarding.preferences.summary", {
          likes: names(likes, t("onboarding.preferences.noneYet")),
          dislikes: names(dislikes, t("onboarding.preferences.none")),
        })}
      </p>
    </>
  );
}
