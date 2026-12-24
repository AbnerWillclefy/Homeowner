import { PREFERENCES, type Baseline, type Preference, type Profile as ProfileData, type Weekday } from "../api/api";
import { ChoreIcon } from "@homeowner/bedrock/home";
import { Checkbox, SegmentedControl, Switch } from "@homeowner/bedrock";
import { ArrowDownToLine, Circle, Dumbbell, ShieldAlert, ThumbsDown, ThumbsUp, TriangleAlert, type LucideIcon } from "lucide-react";
import { choreCategory } from "../../chores/logic/choreCategory";
import { useI18n, type MessageKey } from "../../../shared/i18n";
import { Button } from "../../../shared/ui/Button";
import { RowTile } from "../../../shared/ui/RowTile";
import { BASELINE_LEVELS, levelLabelKey, levelToPoints, pointsToLevel, type BaselineLevel } from "../logic/baselineLevels";
import { categoryLabel, demandLabel, labelText } from "../logic/labels";
import { preferenceCategories } from "../logic/preferenceCategories";
import type { ProfileProblem, ProfileState } from "../hooks/useProfile";
import { DISPLAY_WEEKDAYS, weekdayLabel, weekdayTitle } from "../logic/weekdays";

// Rows split by a hairline, the same in every part.
const ROWS = "flex flex-col divide-y divide-border";
// The Baseline and Preference rows also have a line above the first one, as the artboards draw them.
const LINED = "border-t border-border-strong";

// A tile (`hm-icotile`) for each Demand the API knows; one it does not know gets the shield.
const DEMAND_ICON: Record<string, LucideIcon> = {
  heavy_lifting: Dumbbell,
  bending: ArrowDownToLine,
  heights: TriangleAlert,
  strong_chemicals: ShieldAlert,
};

const PREFERENCE_ICON: Record<Preference, LucideIcon> = { like: ThumbsUp, neutral: Circle, dislike: ThumbsDown };

// The three parts of Me (Baseline, Preferences, Restrictions), as bodies without a heading. The Me tab and each onboarding
// step wrap them in their own heading, and both feed them from one useProfile() call.

const PROBLEM_KEY: Record<ProfileProblem, MessageKey> = {
  offline: "profile.offline",
  error: "profile.error",
  "not-signed-in": "profile.notSignedIn",
};

const PREFERENCE_KEY: Record<Preference, MessageKey> = {
  like: "profile.preference.like",
  neutral: "profile.preference.neutral",
  dislike: "profile.preference.dislike",
};

/**
 * A load problem with Retry, and nothing in any other state: the wait is announced by the caller (the page's
 * status, or the onboarding step), and once the Profile is ready a save or an undo is a toast. A load problem
 * stays inline because it needs Retry.
 */
export function ProfileStatus({ state, retry }: { state: ProfileState; retry(): void }) {
  const { t } = useI18n();
  if (state.kind === "problem") {
    return (
      <>
        <p role="alert" className="my-2">{t(PROBLEM_KEY[state.problem])}</p>
        {state.problem !== "not-signed-in" && (
          <Button variant="secondary" onClick={retry}>
            {t("profile.retry")}
          </Button>
        )}
      </>
    );
  }
  return null;
}

export function BaselineFields({
  baseline,
  onSave,
}: {
  baseline: Baseline;
  onSave(day: Weekday, points: number | null): void;
}) {
  return (
    <div className="flex flex-col">
      {DISPLAY_WEEKDAYS.map((day) => (
        <BaselineRow key={day} day={day} saved={baseline[day]} onSave={onSave} />
      ))}
    </div>
  );
}

export function PreferenceFields({
  profile,
  categories,
  onChange,
}: {
  profile: ProfileData;
  categories: readonly string[];
  onChange(category: string, preference: Preference): void;
}) {
  const { t } = useI18n();
  return (
    <div className="@container flex flex-col">
      {preferenceCategories(categories).map((id) => (
        <PreferenceChoice key={id} id={id} name={labelText(t, categoryLabel(id))} profile={profile} onChange={onChange} />
      ))}
    </div>
  );
}

export function RestrictionFields({
  restrictions,
  demands,
  counts,
  onChange,
}: {
  restrictions: readonly string[];
  demands: readonly string[];
  /** How many Chores demand each id (`demandCounts`); without it the rows have no caption. */
  counts?: Readonly<Record<string, number>>;
  onChange(demand: string, restricted: boolean): void;
}) {
  const { t } = useI18n();
  return (
    <div className={ROWS}>
      {demands.map((id) => {
        const Icon = DEMAND_ICON[id] ?? ShieldAlert;
        const count = counts?.[id] ?? 0;
        return (
          <Switch
            key={id}
            label={labelText(t, demandLabel(id))}
            caption={counts === undefined ? undefined : count === 0 ? t("me.restrictions.demandedByNone") : t("me.restrictions.demandedBy", { count })}
            leading={<RowTile icon={Icon} />}
            checked={restrictions.includes(id)}
            onCheckedChange={(checked) => onChange(id, checked)}
          />
        );
      })}
    </div>
  );
}

/** The onboarding form of the Restrictions: a checkbox row per Demand. Me keeps its switches (`RestrictionFields`). */
export function RestrictionChecks({
  restrictions,
  demands,
  onChange,
}: {
  restrictions: readonly string[];
  demands: readonly string[];
  onChange(demand: string, restricted: boolean): void;
}) {
  const { t } = useI18n();
  return (
    <div className={ROWS}>
      {demands.map((id) => (
        <Checkbox key={id} label={labelText(t, demandLabel(id))} checked={restrictions.includes(id)} onCheckedChange={(checked) => onChange(id, checked === true)} />
      ))}
    </div>
  );
}

function BaselineRow({
  day,
  saved,
  onSave,
}: {
  day: Weekday;
  saved: number | null;
  onSave(day: Weekday, points: number | null): void;
}) {
  const { t, locale } = useI18n();
  // Derived from the saved points, so an old number shows as its nearest level without being rewritten, and a
  // rollback shows the previous level again. Nothing is selected for an unset day (value "").
  const current = pointsToLevel(saved);
  return (
    <div className={`flex min-h-14 items-center gap-2 ${LINED}`}>
      <span aria-hidden="true" className="body min-w-[min(4.5rem,23vw)] shrink-0 first-letter:uppercase">
        {weekdayTitle(day, locale)}
      </span>
      <div className="min-w-0 flex-1">
        <SegmentedControl
          block
          label={weekdayLabel(day, locale)}
          options={BASELINE_LEVELS.map((level) => ({ value: level, label: t(levelLabelKey(level)) }))}
          value={current ?? ""}
          onValueChange={(level) => onSave(day, levelToPoints(level as BaselineLevel))}
        />
      </div>
    </div>
  );
}

function PreferenceChoice({
  id,
  name,
  profile,
  onChange,
}: {
  id: string;
  name: string;
  profile: ProfileData;
  onChange(category: string, preference: Preference): void;
}) {
  const { t } = useI18n();
  const current = profile.preferences[id] ?? "neutral";
  return (
    // At large text the control drops under the name where 144px (the icon and the longest word) do not fit beside it.
    // Large text is read two ways, as in Bedrock's Row: the media query for the browser's font size, the container's rem
    // for iOS Dynamic Type.
    <div className={`flex min-h-16 items-center justify-between gap-x-4 py-2 max-[20em]:flex-wrap max-[20em]:justify-end @max-[16rem]:flex-wrap @max-[16rem]:justify-end ${LINED}`}>
      <span aria-hidden="true" className="flex min-w-0 items-center gap-4 max-[20em]:grow max-[20em]:basis-[144px] @max-[16rem]:grow @max-[16rem]:basis-[144px]">
        <ChoreIcon category={choreCategory(id)} size="lg" />
        <span className="flex min-w-0 flex-col">
          <span className="body-strong [overflow-wrap:anywhere]">{name}</span>
          <span className="caption text-text-muted">{t(PREFERENCE_KEY[current])}</span>
        </span>
      </span>
      <SegmentedControl
        iconOnly
        label={name}
        options={PREFERENCES.map((value) => ({ value, label: t(PREFERENCE_KEY[value]), icon: PREFERENCE_ICON[value] }))}
        value={current}
        onValueChange={(value) => onChange(id, value as Preference)}
      />
    </div>
  );
}
