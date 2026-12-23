import { Button, DescriptionList, Input, Row, Sheet } from "@homeowner/bedrock";
import { Check, ChevronRight, Lock, Share2, UserPlus } from "lucide-react";
import { useRef, useState } from "react";
import { useShell } from "../../../app/components/ShellContext";
import { useI18n, type MessageKey } from "../../../shared/i18n";
import { RowTile } from "../../../shared/ui/RowTile";
import { useSubmitOnce } from "../../../shared/ui/useSubmitOnce";
import { useToast } from "../../../shared/ui/useToast";
import type { Home } from "../../home/api/api";
import { useHomeInvite } from "../hooks/useHomeInvite";
import { inviteLink, shareInvite } from "../logic/share";
import { formatValidUntil } from "../logic/validUntil";

const CREATE_FAILURE_KEY = {
  none: "invite.share.noHome",
  offline: "invite.share.offline",
  "not-signed-in": "invite.failure.notSignedIn",
  error: "invite.share.error",
} as const satisfies Record<string, MessageKey>;

/** What the share button says after a share, and the full sentence a screen reader hears. */
const SHARED = {
  shared: { label: "invite.sheet.shared", status: "invite.share.shared" },
  copied: { label: "invite.sheet.copied", status: "invite.share.copied" },
} as const satisfies Record<string, { label: MessageKey; status: MessageKey }>;

/**
 * A Row of the Residents list ("Convidar um morador") that opens a Sheet. Opening it makes a single-use Invite (and
 * keeps it for the next opening while it is valid), shows when it expires, who can use it and the link in a read-only
 * field, and "Compartilhar link do convite" hands it to the phone's share sheet, or copies it when the browser has none.
 * "Criar um link novo" replaces it and the old link stops working; its button then says so, and the same words are
 * announced, until the Sheet closes. There is no limit state: past 10 open Invites the server retires the oldest. A failed
 * create shows an alert in the Sheet with Retry and the share button stays off; so does a failed Residents list, whose
 * count the Invite waits for, and there Retry reads the list again. The link is built here from
 * the token and the app's own address. After a share the button itself says the link was copied or shared, until the
 * link is replaced or the Sheet closes; only a failed share is a toast.
 */
export function InviteShare({ home }: { home: Home }) {
  const { t, locale } = useI18n();
  const [open, setOpen] = useState(false);
  const [renewed, setRenewed] = useState(false);
  // The last thing that happened, said once: sharing after a renew must not announce the new link again.
  const [said, setSaid] = useState<keyof typeof SHARED | "renewed" | null>(null);
  const shared = said === "renewed" ? null : said;
  const openerRef = useRef<HTMLButtonElement>(null);
  const toast = useToast();
  const { state: roster, reload } = useShell().residents;
  const { invite, failed, retry, renew } = useHomeInvite(home.id, roster.kind === "ready" ? roster.residents.length : null, open);
  // With no count no Invite is made, so a failed list is this Sheet's failure too.
  const failure = roster.kind === "failed" ? "error" : failed;
  const link = invite ? inviteLink(globalThis.location.origin, invite.token) : null;

  const { run: onShare, pending: sharing } = useSubmitOnce(async () => {
    if (link === null) return;
    // Taken back first, so sharing again is seen and announced again.
    setSaid(null);
    const outcome = await shareInvite({ title: t("invite.share.title"), text: t("invite.share.text"), url: link });
    // Closing the share sheet is the person's choice: nothing to confirm.
    if (outcome === "shared" || outcome === "copied") setSaid(outcome);
    else if (outcome === "failed") toast.show({ messageKey: "invite.share.failed", tone: "error" });
  });
  const { run: onRenew, pending: renewing } = useSubmitOnce(async () => {
    const reason = await renew();
    if (reason !== null) toast.show({ messageKey: CREATE_FAILURE_KEY[reason], tone: "error" });
    else {
      setRenewed(true);
      setSaid("renewed");
    }
  });

  return (
    <>
      <Row
        asChild
        className="my-0"
        leading={<RowTile icon={UserPlus} tone="brand" />}
        title={t("invite.share.heading")}
        caption={t("invite.row.caption")}
        trailing={<ChevronRight size={20} aria-hidden="true" className="text-text-muted" />}
      >
        <button ref={openerRef} type="button" aria-haspopup="dialog" onClick={() => setOpen(true)} />
      </Row>
      <Sheet
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (next) return;
          setRenewed(false);
          setSaid(null);
        }}
        returnFocusRef={openerRef}
        title={t("invite.share.heading")}
        subtitle={t("invite.share.hint")}
        closeLabel={t("home.settings.sheet.close")}
        footer={
          <>
            <Button variant={shared ? "success" : "primary"} size="lg" className="w-full" icon={shared ? Check : Share2} loading={sharing} disabled={link === null} onClick={() => void onShare()}>
              {t(shared ? SHARED[shared].label : "invite.share.button")}
            </Button>
            <Button variant="ghost" size="lg" className="w-full" loading={renewing} disabled={link === null} onClick={() => void onRenew()}>
              {t(renewed ? "invite.sheet.renewed" : "invite.sheet.renew")}
            </Button>
            <span role="status" className="sr-only">
              {shared ? t(SHARED[shared].status) : said ? t("invite.sheet.renewed") : ""}
            </span>
          </>
        }
      >
        <div className="flex flex-col gap-4 pb-1">
          {failure !== null && (
            <div role="alert" className="flex flex-col items-start gap-2">
              <p className="m-0 text-danger">{t(CREATE_FAILURE_KEY[failure])}</p>
              {failure !== "none" && (
                <Button variant="secondary" onClick={roster.kind === "failed" ? reload : retry}>
                  {t("home.retry")}
                </Button>
              )}
            </div>
          )}
          {invite === null && failure === null && <p role="status" className="m-0 text-text-muted">{t("invite.sheet.creating")}</p>}
          {invite !== null && link !== null && (
            <>
              <DescriptionList
                divided
                items={[
                  { label: t("invite.sheet.validUntil"), value: formatValidUntil(invite.expiresAt, locale, home.timezone) },
                  { label: t("invite.sheet.uses"), value: t("invite.sheet.usesValue") },
                ]}
              />
              <Input label={t("invite.sheet.link")} hideLabel icon={Lock} readOnly value={link} className="text-ellipsis text-text-muted" />
            </>
          )}
        </div>
      </Sheet>
    </>
  );
}
