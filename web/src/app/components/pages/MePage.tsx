import { useId } from "react";
import { List, Row, SectionHeading } from "@homeowner/bedrock";
import { ChevronRight, History } from "lucide-react";
import { Link } from "react-router";
import { AccountRow } from "../../../domains/auth/components/AccountRow";
import { MeHeader } from "../../../domains/profile/components/MeHeader";
import { MeProfile } from "../../../domains/profile/components/MeProfile";
import { RemindersRow } from "../../../domains/push/components/RemindersRow";
import { useMyCompletions } from "../../../domains/residents/hooks/useMyCompletions";
import { AppearanceRow } from "../../../domains/settings/components/Settings";
import { useI18n } from "../../../shared/i18n";
import { PageLoading } from "../../../shared/ui/PageLoading";
import { RowTile } from "../../../shared/ui/RowTile";
import { useFocusFromState } from "../../hooks/useFocusFromState";
import { ME_COMPLETIONS_ROW_ID } from "../../logic/meRows";
import { ME_COMPLETIONS_PATH } from "../../logic/routes";
import { useAppAuth } from "../AuthProvider";
import { useShell } from "../ShellContext";

/** Only mounted with a Home: reading the history needs one. The row never waits on the count, and a failed read only leaves the caption out. */
function CompletionsRow() {
  const { t } = useI18n();
  const { state } = useMyCompletions();
  const count = state.kind === "ready" ? state.detail.doneLast30Days : null;
  const caption = count === null ? undefined : count === 0 ? t("me.completions.none") : t("me.completions.count", { count });
  return (
    <Row
      asChild
      leading={<RowTile icon={History} />}
      title={t("me.completions.heading")}
      caption={caption}
      trailing={<ChevronRight size={20} aria-hidden="true" className="text-text-muted" />}
    >
      <Link id={ME_COMPLETIONS_ROW_ID} to={ME_COMPLETIONS_PATH} />
    </Row>
  );
}

/**
 * Me, in the order of the Eu artboard: the person's row (name as the page's `h1`), "how the plan knows you" (rows
 * for the Baseline, Preferences and Restrictions, each opening a Sheet), the History row to Minhas conclusões (only
 * with a Home), and the App rows (Appearance and language, Reminders and the account with sign out, each opening a
 * Sheet). There is no page header: the name is the title, and the column starts 24px down (the artboard's `hm-scroll` with `padding-top: 24px`). MePage owns the column, so the App rows still show when the profile details fail to load.
 */
export function MePage() {
  const { t } = useI18n();
  const historyId = useId();
  const appId = useId();
  const auth = useAppAuth();
  const { home } = useShell();
  useFocusFromState();
  if (auth.state.kind !== "signed-in") return null;
  return (
    <PageLoading message={t("profile.loading")}>
      <div data-slot="tab-body" className="flex flex-col gap-4 pt-6 pb-6">
        <MeHeader />
        <MeProfile />
        {/* Only a Resident with a Home has a history; the section stands alone, so the rows never wait on it. */}
        {home.state.kind === "ready" && (
          <section aria-labelledby={historyId} className="mt-0 flex flex-col gap-2">
            <SectionHeading variant="label" id={historyId} title={t("me.group.history")} />
            <List>
              <CompletionsRow />
            </List>
          </section>
        )}
        <section aria-labelledby={appId} className="mt-0 flex flex-col gap-2">
          <SectionHeading variant="label" id={appId} title={t("me.group.app")} />
          <List>
            <AppearanceRow />
            <RemindersRow />
            {/* Signing out is on purpose: the guard then sends the person to sign-in without remembering this tab. */}
            <AccountRow email={auth.state.email} offline={auth.state.offline} onSignOut={auth.signOut} />
          </List>
        </section>
      </div>
    </PageLoading>
  );
}
