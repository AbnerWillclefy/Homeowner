import { Banner, Button, Card, Dialog, Input, List, Row, Sheet } from "@homeowner/bedrock";
import { Ellipsis, Lock } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useI18n } from "../../../shared/i18n/I18nProvider";
import type { MessageKey } from "../../../shared/i18n/catalogs";
import { useMediaQuery } from "../../../shared/useMediaQuery";
import { useCredentials } from "../hooks/useFinanceSettings";

// Duplicates --bp-desktop in Bedrock's tokens.css: matchMedia cannot read custom properties.
const DESKTOP = "(min-width: 1024px)";

/** The remove confirmation, inside the Sheet that "Trocar" opens. */
function RemoveButton({ remove }: { remove(): void }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      trigger={<Button size="sm" variant="secondary">{t("settings.creds.remove")}</Button>}
      title={t("settings.creds.removeTitle")}
      description={t("settings.creds.removeBody")}
      cancelLabel={t("settings.creds.cancel")}
      confirmLabel={t("settings.creds.removeConfirm")}
      onConfirm={remove}
    />
  );
}

/** The saved credentials' row: a "Trocar" button on desktop, the artboard's list row with a 48px menu button on the phone; both open the Sheet. */
function SavedRow({ desktop, onManage }: { desktop: boolean; onManage(): void }) {
  const { t } = useI18n();
  if (desktop)
    return (
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col">
          <span className="body">{t("settings.creds.savedTitle")}</span>
          <span className="body text-text-muted tabular-nums">{t("settings.creds.encrypted")}</span>
        </div>
        <Button size="sm" variant="secondary" onClick={onManage}>{t("settings.creds.replace")}</Button>
      </div>
    );
  return (
    <List className="overflow-visible rounded-none border-0 bg-transparent">
      {/* The row bleeds 8px past the list into the card's padding, as `.br-listrow` does, so its hover and focus ring reach past the text. */}
      <Row
        className="-mx-2 px-2"
        leading={
          <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-md bg-brand-soft text-brand">
            <Lock className="size-4" />
          </span>
        }
        title={t("settings.creds.savedTitle")}
        caption={t("settings.creds.encrypted")}
        trailing={
          <Button icon={Ellipsis} variant="secondary" className="size-control-lg shrink-0 rounded-full border-border bg-surface px-0" onClick={onManage}>
            <span className="sr-only">{t("settings.creds.manage")}</span>
          </Button>
        }
      />
    </List>
  );
}

const FAILURE: Record<"invalid" | "rejected" | "error", MessageKey> = {
  invalid: "settings.creds.invalid",
  rejected: "settings.creds.rejected",
  error: "settings.creds.failed",
};

/**
 * The MeuPluggy credentials. The two fields are uncontrolled: the values live in the inputs only, are read at submit
 * and cleared once saved; the Secret is masked and neither is offered to autofill. Saved credentials are never shown.
 */
export function CredentialsCard() {
  const { t } = useI18n();
  const { saved, loading, failed, save, remove } = useCredentials();
  const [editing, setEditing] = useState(false);
  const [failure, setFailure] = useState<MessageKey | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setSaving(true);
    const result = await save(String(data.get("clientId") ?? "").trim(), String(data.get("clientSecret") ?? "").trim());
    setSaving(false);
    setFailure(result === "ok" ? null : FAILURE[result]);
    if (result === "ok") {
      form.reset();
      setEditing(false);
    }
  }

  const removeSaved = () =>
    void remove().then((ok) => {
      setFailure(ok ? null : "settings.creds.failed");
      if (ok) setEditing(false);
    });

  const desktop = useMediaQuery(DESKTOP);
  const form = (
    <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
      <Input label={t("settings.creds.clientId")} name="clientId" type="text" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} required />
      <Input label={t("settings.creds.clientSecret")} name="clientSecret" type="password" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} required />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={saving}>
          {t("settings.creds.save")}
        </Button>
        {editing && (
          <Button variant="secondary" disabled={saving} onClick={() => setEditing(false)}>
            {t("settings.creds.cancel")}
          </Button>
        )}
      </div>
      {failure && <Banner tone="danger">{t(failure)}</Banner>}
    </form>
  );
  return (
    <Card variant={desktop ? "default" : "compact"} className="gap-4">
      <h2 className="section-title">{t("settings.creds.title")}</h2>
      {failed ? (
        <Banner tone="danger">{t("settings.creds.loadFailed")}</Banner>
      ) : (
        !loading && (
          saved ? (
            <SavedRow desktop={desktop} onManage={() => {
              setFailure(null);
              setEditing(true);
            }} />
          ) : (
            <span className="body">{t("settings.creds.none")}</span>
          )
        )
      )}
      {!loading && saved === false && form}
      {saved && (
        <Sheet open={editing} onOpenChange={setEditing} title={t("settings.creds.title")} closeLabel={t("app.close")}>
          {form}
          <div className="mt-4">
            <RemoveButton remove={removeSaved} />
          </div>
        </Sheet>
      )}
    </Card>
  );
}
