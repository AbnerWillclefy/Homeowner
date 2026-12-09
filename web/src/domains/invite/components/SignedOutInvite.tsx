import { useQuery } from "@tanstack/react-query";
import { House } from "lucide-react";
import { Button, EntryLayout } from "@homeowner/bedrock";
import { useI18n } from "../../../shared/i18n";
import { EntryIllustration } from "../../auth/components/EntryIllustration";
import { EntryTrust } from "../../auth/components/EntryTrust";
import { inviteQuery } from "../api/queries";
import { DEAD_INVITE_KEY, isDeadInvite } from "../logic/deadInvite";
import { inviteExpiryDay } from "../logic/expiry";

interface Props {
  token: string;
  /** "Criar conta": on to the sign-up screen, the Invite kept. */
  onCreateAccount(): void;
  /** "Já tenho login": on to sign-in, the Invite kept. */
  onHaveLogin(): void;
  /** Forget the Invite (and show sign-in). */
  onDismiss(): void;
}

/**
 * The screen at /invite, for a signed-out person who opened an Invite link. It checks the link first (looking never
 * uses it up): a dead link is explained, a good one is shown as a card with the day it stops working, and the person
 * chooses to create an account or sign in. The link stays in storage, so the join happens after sign-in. The API
 * tells a signed-out caller nothing of the Home or who invited, so the card says none of it.
 */
export function SignedOutInvite({ token, onCreateAccount, onHaveLogin, onDismiss }: Props) {
  const { t, locale } = useI18n();
  const { data: found, isError: lookupFailed } = useQuery(inviteQuery(token));

  const illustration = <EntryIllustration badge={House} />;

  if (found === undefined && !lookupFailed) {
    return (
      <EntryLayout stepKey="checking" illustration={illustration} title={t("invite.checking")}>
        {null}
      </EntryLayout>
    );
  }

  if (found !== undefined && isDeadInvite(found)) {
    return (
      <EntryLayout stepKey="dead" illustration={illustration} title={t("invite.dead.heading")}>
        <p role="alert" className="body m-0">{t(DEAD_INVITE_KEY[found.kind])}</p>
        <Button variant="secondary" size="lg" className="w-full" onClick={onDismiss}>
          {t("invite.dead.continue")}
        </Button>
      </EntryLayout>
    );
  }

  // The check itself failed (offline or an error): the person can still sign up, with a note and no expiry line.
  const expiresAt = found?.kind === "valid" ? found.expiresAt : null;
  return (
    <EntryLayout stepKey="valid" illustration={illustration} title={t("invite.signedOut.heading")} subtitle={t("invite.signedOut.explain")}>
      <div className="flex items-center gap-4 rounded-lg border border-border bg-surface p-4">
        <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-full bg-entry-accent-soft text-entry-accent">
          <House className="size-6" />
        </span>
        <div className="flex min-w-0 flex-col">
          <span className="caption font-semibold text-text-muted">{t("invite.signedOut.label")}</span>
          <span className="section-title">{t("invite.signedOut.title")}</span>
          {expiresAt !== null && <span className="caption text-text-muted">{t("invite.signedOut.expiry", { date: inviteExpiryDay(expiresAt, locale) })}</span>}
        </div>
      </div>
      {expiresAt === null && <p role="status" className="body m-0">{t("invite.lookup.problem")}</p>}
      <div className="flex flex-col gap-2">
        <Button size="lg" className="w-full" onClick={onCreateAccount}>
          {t("invite.signedOut.create")}
        </Button>
        <Button variant="secondary" size="lg" className="w-full" onClick={onHaveLogin}>
          {t("invite.signedOut.haveLogin")}
        </Button>
      </div>
      <EntryTrust>{t("invite.signedOut.next")}</EntryTrust>
    </EntryLayout>
  );
}
