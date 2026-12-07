import { Banner, Button, Dialog } from "@homeowner/bedrock";
import { useState } from "react";
import { useI18n } from "../../../shared/i18n/I18nProvider";
import { useRemoveItem } from "../hooks/useSources";

/** "Remover" on a bank's row: one confirmation that names every Source the bank holds, because the whole connection goes, not one Source. */
export function RemoveBank({ itemId, name, sourceNames }: { itemId: string; name: string; sourceNames: string[] }) {
  const { t, locale } = useI18n();
  const [open, setOpen] = useState(false);
  const { remove, pending, failed, reset } = useRemoveItem();
  const sources = new Intl.ListFormat(locale, { style: "long", type: "conjunction" }).format(sourceNames.length > 0 ? sourceNames : [name]);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        reset();
      }}
      trigger={<Button variant="ghost" size="sm" className="text-danger" aria-label={t("sources.removeFor", { name })}>{t("sources.remove")}</Button>}
      title={t("sources.remove.title")}
      description={t("sources.remove.body", { sources })}
      cancelLabel={t("sources.remove.cancel")}
      confirmLabel={t("sources.remove.confirm")}
      pending={pending}
      onConfirm={() => void remove(itemId).then((done) => done && setOpen(false))}
    >
      {failed && <Banner tone="danger">{t("sources.remove.failed")}</Banner>}
    </Dialog>
  );
}
