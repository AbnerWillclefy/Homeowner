import { Badge, Banner, Button, Card, Dialog, EmptyState, Skeleton, Toast, ToastProvider } from "@homeowner/bedrock";
import { Package, Plus, RefreshCw, ShoppingCart } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { useMediaQuery } from "../../shared/useMediaQuery";
import { useI18n } from "../../shared/i18n/I18nProvider";
import { saoPauloDay } from "../../shared/month/month";
import { PageHeader } from "../../shared/PageHeader";
import type { PantryItem } from "./api";
import { AddItemForm } from "./components/AddItemForm";
import { AddReceiptSheet } from "./components/AddReceiptSheet";
import { ItemDetailSheet } from "./components/ItemDetailSheet";
import { ItemSheet } from "./components/ItemSheet";
import { PantryRows } from "./components/PantryRows";
import { usePantry } from "./hooks/usePantry";
import { groupItems } from "./logic/pantry";
import { BODY_GRID } from "../../shared/grid";

// Duplicates --bp-desktop in Bedrock's tokens.css: matchMedia cannot read custom properties.
const DESKTOP = "(min-width: 1024px)";

/**
 * "Despensa" at `/pantry`: what is at home and what ran out. One tap on "Acabou" moves the item at once and offers "Desfazer".
 * "Adicionar nota", the header's primary action, opens the receipt Sheet; "Lista de compras" links to the shopping list.
 * The "Novo item" form sits in the "Na despensa" card from 1024px; below it, it sits bare after the lists, the last thing on the page.
 */
export function PantryPage() {
  const { t } = useI18n();
  const { data, loading, failed, reload, refresh, notice, busy, setRanOut, setRanOutOn, add, update, remove } = usePantry();
  const [editing, setEditing] = useState<PantryItem | null>(null);
  const [deleting, setDeleting] = useState<PantryItem | null>(null);
  const [toast, setToast] = useState<PantryItem | null>(null);
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [receipt, setReceipt] = useState(false);
  const receiptOpener = useRef<HTMLElement | null>(null);
  const desktop = useMediaQuery(DESKTOP);
  // The row a Sheet opened from: focus goes back to its name button when the last Sheet or question closes.
  const opener = useRef<string | null>(null);

  const viewing = (data ?? []).find((i) => i.id === viewingId);

  useEffect(() => {
    if (editing || deleting || viewing || !opener.current) return;
    document.querySelector<HTMLElement>(`[data-item="${CSS.escape(opener.current)}"] [data-open]`)?.focus();
    opener.current = null;
  }, [editing, deleting, viewing]);

  const openReceipt = () => { receiptOpener.current = document.activeElement as HTMLElement | null; setReceipt(true); };
  // The Sheet has no trigger of its own, so focus goes back to the header action that opened it.
  const changeReceipt = (next: boolean) => {
    setReceipt(next);
    if (!next) setTimeout(() => receiptOpener.current?.focus());
  };

  // A deleted item takes its Sheet with it; one deleted on another device is gone too, and the Pantry is read again.
  const closeGone = useCallback(() => { setViewingId(null); refresh(); }, [refresh]);

  const items = data ?? [];
  const { out, stock } = groupItems(items);
  const today = saoPauloDay(new Date());
  const subtitle =
    data &&
    [
      t(items.length === 1 ? "pantry.count.one" : "pantry.count.many", { count: items.length }),
      ...(items.length === 0 ? [] : [t(out.length === 1 ? "pantry.outCount.one" : "pantry.outCount.many", { count: out.length })]),
    ].join(" · ");
  const ranOut = async (item: PantryItem) => {
    setToast(null);
    if (await setRanOut(item, true)) setToast(item);
  };
  const rows = (list: PantryItem[], caption: string) => (
    <PantryRows
      rows={list}
      caption={caption}
      today={today}
      busy={busy}
      onRanOut={(i) => void ranOut(i)}
      onOpen={(i) => { opener.current = i.id; setViewingId(i.id); }}
    />
  );

  return (
    <ToastProvider label={t("pantry.toast.region")}>
      <section className="flex flex-col gap-6">
        <PageHeader
          title={t("nav.pantry")}
          subtitle={subtitle}
          tools={
            <Button asChild variant="secondary" className="max-desktop:size-control-lg max-desktop:rounded-full max-desktop:px-0">
              <Link to="/pantry/list"><ShoppingCart className="size-4" aria-hidden /><span className="max-desktop:sr-only">{t("pantry.list")}</span></Link>
            </Button>
          }
          action={{ label: t("receipt.open"), icon: Plus, onClick: openReceipt }}
          hideValues
        />
        <AddReceiptSheet open={receipt} onOpenChange={changeReceipt} />

        {notice && <Banner tone="danger">{t(notice === "gone" ? "pantry.gone" : "pantry.failed")}</Banner>}

        <div className={`${BODY_GRID} desktop:items-start`}>
          {loading ? (
            <>
              <Card aria-busy="true" aria-label={t("pantry.loading")} className="desktop:col-span-5">
                {[0, 1].map((i) => <Skeleton key={i} className="h-12 w-full" />)}
              </Card>
              <Card aria-busy="true" aria-label={t("pantry.loading")} className="desktop:col-span-7">
                {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-12 w-full" />)}
              </Card>
            </>
          ) : failed || !data ? (
            <div className="desktop:col-span-12">
              <Banner tone="danger" action={<Button variant="ghost" size="sm" icon={RefreshCw} onClick={reload}>{t("pantry.error.retry")}</Button>}>
                {t("pantry.error")}
              </Banner>
            </div>
          ) : items.length === 0 ? (
            <Card className="desktop:col-span-12">
              <EmptyState icon={Package} title={t("pantry.empty.title")} message={t("pantry.empty.message")} />
              <div className="mx-auto w-full max-w-md">
                <AddItemForm add={add} />
              </div>
            </Card>
          ) : (
            <>
              <Card variant={desktop ? "default" : "compact"} className="min-w-0 desktop:col-span-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className={desktop ? "section-title" : "card-label text-text-muted"}>{t("pantry.outHead")}</h2>
                  <Badge tone="danger">{out.length}</Badge>
                </div>
                {out.length === 0 ? <p className="body text-text-muted">{t("pantry.out.none")}</p> : rows(out, t("pantry.outCaption"))}
              </Card>
              <Card variant={desktop ? "default" : "compact"} className="min-w-0 desktop:col-span-7">
                <div className="flex items-center justify-between gap-2">
                  <h2 className={desktop ? "section-title" : "card-label text-text-muted"}>{t("pantry.inHead")}</h2>
                  <Badge>{stock.length}</Badge>
                </div>
                {desktop && <AddItemForm add={add} />}
                {stock.length === 0 ? <p className="body text-text-muted">{t("pantry.stock.none")}</p> : rows(stock, t("pantry.inCaption"))}
              </Card>
              {!desktop && <AddItemForm add={add} size="lg" />}
            </>
          )}
        </div>

        {viewing && (
          <ItemDetailSheet
            key={viewing.id}
            item={viewing}
            busy={busy.has(viewing.id)}
            onRanOut={(i) => { setViewingId(null); void ranOut(i); }}
            onRanOutOn={(i, on) => setRanOutOn(i.id, on, i.state === "ran_out")}
            onKind={(i, unitKind) => update(i.id, { unitKind })}
            onEdit={(i) => { setViewingId(null); setEditing(i); }}
            onDelete={(i) => { setViewingId(null); setDeleting(i); }}
            onClose={() => setViewingId(null)}
            onGone={closeGone}
          />
        )}
        {editing && <ItemSheet key={editing.id} item={editing} save={(patch) => update(editing.id, patch)} onClose={() => setEditing(null)} />}
        {deleting && (
          <Dialog
            open
            onOpenChange={(open) => !open && setDeleting(null)}
            title={t("pantry.delete.title")}
            description={t("pantry.delete.body", { name: deleting.name })}
            cancelLabel={t("pantry.form.cancel")}
            confirmLabel={t("pantry.delete")}
            onConfirm={() => void remove(deleting.id)}
          />
        )}
        <Toast
          open={toast !== null}
          onOpenChange={(open) => !open && setToast(null)}
          tone="positive"
          title={t("pantry.toast.ranOut", { name: toast?.name ?? "" })}
          closeLabel={t("app.close")}
          action={toast ? { label: t("pantry.toast.undo"), altText: t("pantry.toast.undoAlt", { name: toast.name }), onClick: () => void setRanOut(toast, false) } : undefined}
        />
      </section>
    </ToastProvider>
  );
}
