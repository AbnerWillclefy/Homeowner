import { useEffect, useRef } from "react";
import { Circle, ThumbsDown, ThumbsUp } from "lucide-react";
import { Banner, Button, Card, Checkbox, PageHeader, SegmentedControl } from "@homeowner/bedrock";
import { ChoreIcon } from "@homeowner/bedrock/home";
import { HealthBanner } from "../../../app/components/HealthBanner";
import type { Chore } from "../../chores/api/api";
import { choreCategory } from "../../chores/logic/choreCategory";
import { effortName } from "../../chores/logic/effortLevels";
import { useHome } from "../../home/hooks/useHome";
import { PREFERENCES, type Preference } from "../../profile/api/api";
import { categoryLabel, labelText } from "../../profile/logic/labels";
import { useI18n, type MessageKey } from "../../../shared/i18n";
import { useRatingStep } from "../hooks/useRatingStep";

const PREFERENCE: Record<Preference, { key: MessageKey; icon: typeof Circle }> = {
  like: { key: "profile.preference.like", icon: ThumbsUp },
  neutral: { key: "profile.preference.neutral", icon: Circle },
  dislike: { key: "profile.preference.dislike", icon: ThumbsDown },
};

const isPreference = (value: string): value is Preference => (PREFERENCES as readonly string[]).includes(value);

interface Props {
  /** The step is over: skipped, done, or there was nothing to rate. */
  onClose(): void;
}

/**
 * A page, shown once right after joining a Home (the Shell and the welcome layout draw it in place of their own
 * content): rate the Home's most demanding Chores and mark any that cannot be done. It is skippable from the top bar,
 * and closes by itself when the Home has no Chores. A Chore marked "cannot do" keeps its saved preference but cannot change it.
 */
export function RatingStep({ onClose }: Props) {
  const { t } = useI18n();
  const { state: home } = useHome();
  const { state, settingOf, setPreference, setRestricted } = useRatingStep();
  const empty = state.kind === "ready" && state.chores.length === 0;
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (empty) onClose();
  }, [empty, onClose]);

  // The page replaces what was on screen, so focus goes to its heading, as on any new screen.
  useEffect(() => heading.current?.focus(), []);

  // Nothing to rate: closing, so do not flash the page.
  if (empty) return null;

  const homeName = home.kind === "ready" ? home.home.name : null;
  return (
    <main tabIndex={-1} className="tab-page mx-auto flex min-h-dvh w-full max-w-lg flex-col focus:outline-none" aria-labelledby="rating-heading">
      <HealthBanner />
      <div className="flex items-center justify-end">
        <Button variant="ghost" onClick={onClose}>
          {t("invite.rating.skip")}
        </Button>
      </div>
      <div className="flex flex-1 flex-col gap-4 pb-6">
        {homeName !== null && <Banner tone="positive">{homeName === "" ? t("invite.rating.joinedUnnamed") : t("invite.rating.joined", { home: homeName })}</Banner>}
        <PageHeader id="rating-heading" headingRef={heading} title={t("invite.rating.heading")} subtitle={t("invite.rating.subtitle")} wrapSubtitle />

        {state.kind === "loading" && <p role="status" className="m-0 text-text-muted">{t("invite.rating.loading")}</p>}
        {state.kind === "problem" && <p role="alert" className="m-0">{t("invite.rating.problem")}</p>}

        {state.kind === "ready" &&
          state.chores.map((chore: Chore) => {
            const setting = settingOf(chore.id);
            return (
              <Card key={chore.id} variant="compact" className="gap-2" role="group" aria-labelledby={`rating-name-${chore.id}`}>
                {/* The control drops below when the icon and name are left with under 9rem (6rem for the name): a 320px screen, or the largest text size. */}
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                  <span className="flex min-w-0 flex-1 basis-36 items-center gap-4">
                    <ChoreIcon size="md" category={choreCategory(chore.category)} />
                    <span className="flex min-w-0 flex-col">
                      <span id={`rating-name-${chore.id}`} className="body-strong">{chore.name}</span>
                      <span className="caption text-text-muted">
                        {labelText(t, categoryLabel(chore.category))} · {effortName(t, chore.baseEffort)}
                      </span>
                    </span>
                  </span>
                  <span className="shrink-0">
                    <SegmentedControl
                      iconOnly
                      disabled={setting.restricted}
                      label={t("invite.rating.preferenceOf", { chore: chore.name })}
                      value={setting.preference}
                      onValueChange={(next) => isPreference(next) && setPreference(chore.id, next, setting.preference)}
                      options={PREFERENCES.map((value) => ({ value, label: t(PREFERENCE[value].key), icon: PREFERENCE[value].icon }))}
                    />
                  </span>
                </div>
                <Checkbox
                  compact
                  label={t("invite.rating.restricted")}
                  checked={setting.restricted}
                  onCheckedChange={(checked) => setRestricted(chore.id, checked === true)}
                />
              </Card>
            );
          })}

        {state.kind === "ready" && (
          <Button size="lg" className="w-full" onClick={onClose}>
            {t("invite.rating.done")}
          </Button>
        )}
      </div>
    </main>
  );
}
