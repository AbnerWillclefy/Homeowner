import { useQuery } from "@tanstack/react-query";
import { House } from "lucide-react";
import { Button, Card, CardLabel, PageHeader } from "@homeowner/bedrock";
import { useI18n } from "../../../shared/i18n";
import { Logo } from "../../../shared/ui/Logo";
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

  const brand = (
    <div className="mt-8">
      <Logo />
    </div>
  );

  if (found === undefined && !lookupFailed) {
    return (
      <section className="flex flex-1 flex-col gap-6">
        {brand}
        <p role="status" className="m-0 text-text-muted">{t("invite.checking")}</p>
      </section>
    );
  }

  if (found !== undefined && isDeadInvite(found)) {
    return (
      <section aria-labelledby="invite-heading" className="flex flex-1 flex-col gap-6">
        {brand}
        <PageHeader id="invite-heading" title={t("invite.signedOut.heading")} />
        <p role="alert" className="m-0">{t(DEAD_INVITE_KEY[found.kind])}</p>
        <div className="mt-auto flex flex-col gap-2">
          <Button variant="secondary" size="lg" className="w-full" onClick={onDismiss}>
            {t("invite.dead.continue")}
          </Button>
        </div>
      </section>
    );
  }

  // The check itself failed (offline or an error): the person can still sign up, with a note and no expiry line.
  const expiresAt = found?.kind === "valid" ? found.expiresAt : null;
  return (
    <section aria-labelledby="invite-heading" className="flex flex-1 flex-col gap-6">
      {brand}
      <Card variant="hero" className="gap-4 p-4">
        <div className="flex items-center gap-4">
          <span aria-hidden="true" className="inline-flex size-18 shrink-0 items-center justify-center rounded-full bg-on-hero text-hero">
            <House className="size-9" />
          </span>
          <div className="flex min-w-0 flex-col">
            <CardLabel>{t("invite.signedOut.label")}</CardLabel>
            <h1 id="invite-heading" className="section-title m-0">{t("invite.signedOut.title")}</h1>
          </div>
        </div>
        <p className="body m-0 text-text-muted">{t("invite.signedOut.explain")}</p>
      </Card>
      {expiresAt === null && <p role="status" className="m-0">{t("invite.lookup.problem")}</p>}
      <p className="body m-0 text-text-muted">{t("invite.signedOut.next")}</p>
      <div className="mt-auto flex flex-col gap-2">
        <Button size="lg" className="w-full" onClick={onCreateAccount}>
          {t("signUp.submit")}
        </Button>
        <Button variant="secondary" size="lg" className="w-full" onClick={onHaveLogin}>
          {t("invite.signedOut.haveLogin")}
        </Button>
        {expiresAt !== null && (
          <p className="caption m-0 text-center text-text-muted">{t("invite.signedOut.expiry", { date: inviteExpiryDay(expiresAt, locale) })}</p>
        )}
      </div>
    </section>
  );
}
