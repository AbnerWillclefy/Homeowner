import { Toast, ToastProvider } from "@homeowner/bedrock";
import { useI18n } from "../../../shared/i18n/I18nProvider";
import type { MessageKey } from "../../../shared/i18n/catalogs";
import type { Transaction } from "../api";

const TITLES: Record<"type" | "category" | "note", MessageKey> = { type: "tx.toast.type", category: "tx.toast.category", note: "tx.toast.note" };

/** The last change, for Undo: the row before it and as it was left. */
export interface UndoChange {
  kind: "type" | "category" | "note";
  before: Transaction;
  after: Transaction;
}

/**
 * The "changed, Undo" notice, with its own viewport. A modal panel hides the page from screen readers and the keyboard,
 * so one instance lives inside the panel and another on the page, and only one of them is open.
 * `lifted` raises it above the floating Ask button, 64px (rv-toastwrap--fab).
 */
export function UndoToast({ change, open, lifted, onClose, onUndo }: { change: UndoChange | null; open: boolean; lifted?: boolean; onClose(): void; onUndo(change: UndoChange): void }) {
  const { t } = useI18n();
  return (
    <ToastProvider label={t("tx.toast.region")} viewportClassName={lifted ? "bottom-[calc(var(--space-16)+4rem+env(safe-area-inset-bottom))]" : undefined}>
      <Toast
        open={open && change !== null}
        onOpenChange={(next) => !next && onClose()}
        tone="positive"
        title={change ? t(TITLES[change.kind]) : ""}
        closeLabel={t("app.close")}
        action={change ? { label: t("tx.toast.undo"), altText: t("tx.toast.undoAlt", { name: change.after.description }), onClick: () => onUndo(change) } : undefined}
      />
    </ToastProvider>
  );
}
