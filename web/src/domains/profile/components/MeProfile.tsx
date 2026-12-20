import { useId } from "react";
import { List, SectionHeading } from "@homeowner/bedrock";
import { BatteryMedium, Heart, ShieldAlert } from "lucide-react";
import { InsightsRow } from "../../insight/components/InsightsRow";
import { useI18n } from "../../../shared/i18n";
import { useReportFetching, useReportFirstLoad } from "../../../shared/ui/PageLoading";
import { RowTile } from "../../../shared/ui/RowTile";
import { SheetRow } from "../../../shared/ui/SheetRow";
import { useProfile } from "../hooks/useProfile";
import { baselineCaption, preferenceCaption } from "../logic/captions";
import { demandLabel, labelText } from "../logic/labels";
import { BaselineFields, PreferenceFields, ProfileStatus } from "./ProfileSections";
import { ProfileSkeleton } from "./ProfileSkeleton";
import { RestrictionsBody } from "./RestrictionsBody";

/**
 * The first part of Me, "how the plan knows you": the Baseline, Preferences and Restrictions as rows with the
 * current choice under each name, each opening a Sheet with the same fields onboarding shows one step at a time,
 * then the Weekly insights row, which opens its own page.
 * Each control saves on its own as soon as it changes, and its toast offers Desfazer, which writes the old value
 * of that control back.
 *
 * While the details load, only the skeleton shows; when they fail, only the alert and Retry, and the insights row. Never empty rows. It is
 * a section of its own: the rows MePage places after it never wait on it.
 */
export function MeProfile() {
  const { t, locale } = useI18n();
  const headingId = useId();
  const { state, refreshing, retry, setBaseline, setPreference, setRestricted } = useProfile();

  // The page's one status announces the wait; the skeleton shows after 300ms. Only the first load and a Retry load.
  const showSkeleton = useReportFirstLoad(state.kind === "loading");
  // A read behind a profile already on screen shows the quiet indicator in the header, never a skeleton.
  useReportFetching(refreshing);

  return (
    <section aria-labelledby={headingId} className="mt-0 flex flex-col gap-2">
      <SectionHeading variant="label" id={headingId} title={t("me.group.plan")} />
      {showSkeleton && <ProfileSkeleton />}
      {/* Load problems only; each save or undo is a toast, announced once by the toast region. */}
      <ProfileStatus state={state} retry={retry} />

      {/* The insights row needs nothing from the profile, so it stays when the details fail. */}
      {(state.kind === "ready" || state.kind === "problem") && (
        <List>
          {state.kind === "ready" && (
            <>
              <SheetRow
                icon={<RowTile icon={BatteryMedium} />}
                title={t("profile.baseline.heading")}
                caption={baselineCaption(state.profile.baseline, t, locale)}
                subtitle={t("profile.baseline.hint")}
                size="full"
              >
                <BaselineFields baseline={state.profile.baseline} onSave={setBaseline} />
                <p className="caption mt-2 mb-4 text-text-muted">{t("me.baseline.saveNote")}</p>
              </SheetRow>
              <SheetRow
                icon={<RowTile icon={Heart} />}
                title={t("profile.preferences.heading")}
                caption={preferenceCaption(state.profile.preferences, state.categories, t, locale)}
                subtitle={t("profile.preferences.hint")}
                size="full"
              >
                <PreferenceFields profile={state.profile} categories={state.categories} onChange={setPreference} />
              </SheetRow>
              <SheetRow
                icon={<RowTile icon={ShieldAlert} />}
                title={t("profile.restrictions.heading")}
                caption={
                  state.profile.restrictions.length === 0
                    ? t("me.restrictions.none")
                    : state.profile.restrictions.length === 1
                      ? labelText(t, demandLabel(state.profile.restrictions[0]!))
                      : t("me.restrictions.count", { count: state.profile.restrictions.length })
                }
                subtitle={t("profile.restrictions.hint")}
              >
                <RestrictionsBody restrictions={state.profile.restrictions} demands={state.demands} onChange={setRestricted} />
              </SheetRow>
            </>
          )}
          <InsightsRow />
        </List>
      )}
    </section>
  );
}
