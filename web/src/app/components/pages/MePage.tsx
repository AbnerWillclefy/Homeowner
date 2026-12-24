import { useId } from "react";
import { List, SectionHeading } from "@homeowner/bedrock";
import { AccountRow } from "../../../domains/auth/components/AccountRow";
import { MeAway } from "../../../domains/profile/components/MeAway";
import { MeHeader } from "../../../domains/profile/components/MeHeader";
import { MeProfile } from "../../../domains/profile/components/MeProfile";
import { RankingEntryRow } from "../../../domains/ranks/components/RankingEntryRow";
import { RemindersRow } from "../../../domains/push/components/RemindersRow";
import { AppearanceRow } from "../../../domains/settings/components/Settings";
import { VoiceConfirmRow } from "../../../domains/settings/components/VoiceConfirmRow";
import { useI18n } from "../../../shared/i18n";
import { PageLoading } from "../../../shared/ui/PageLoading";
import { useFocusFromState } from "../../hooks/useFocusFromState";
import { useAppAuth } from "../AuthProvider";

/**
 * Me, in the order of the Eu artboard: the person's row (name as the page's `h1`), Competição (the Ranking row, which opens its page, and the Ausência row, `MeAway`, which opens a Sheet), "how the plan knows you" (rows
 * for the Baseline, Preferences and Restrictions, each opening a Sheet, then Resumos da semana, which opens its own page), and the App rows (Theme and language, the Confirm voice actions switch where the microphone shows, Reminders and the account with sign out, each opening a
 * Sheet). There is no page header: the name is the title, and the column starts 24px down (the artboard's `hm-scroll` with `padding-top: 24px`). MePage owns the column, so the App rows still show when the profile details fail to load.
 */
export function MePage() {
  const { t } = useI18n();
  const appId = useId();
  const competingId = useId();
  const auth = useAppAuth();
  useFocusFromState();
  if (auth.state.kind !== "signed-in") return null;
  return (
    <PageLoading message={t("profile.loading")}>
      <div data-slot="tab-body" className="flex flex-col gap-4 pt-6 pb-6">
        <MeHeader />
        <section aria-labelledby={competingId} className="mt-0 flex flex-col gap-2">
          <SectionHeading variant="label" id={competingId} title={t("me.group.competing")} />
          <List>
            <RankingEntryRow />
            <MeAway />
          </List>
        </section>
        <MeProfile />
        <section aria-labelledby={appId} className="mt-0 flex flex-col gap-2">
          <SectionHeading variant="label" id={appId} title={t("me.group.app")} />
          <List>
            <AppearanceRow />
            <VoiceConfirmRow />
            <RemindersRow />
            {/* Signing out is on purpose: the guard then sends the person to sign-in without remembering this tab. */}
            <AccountRow email={auth.state.email} offline={auth.state.offline} onSignOut={auth.signOut} />
          </List>
        </section>
      </div>
    </PageLoading>
  );
}
