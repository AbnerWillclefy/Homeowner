import { Banner, Button, Input, Select, Sheet } from "@homeowner/bedrock";
import { CategoryIcon } from "@homeowner/bedrock/finance";
import { Pencil } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useI18n } from "../../../shared/i18n/I18nProvider";
import { formatDay } from "../../../shared/month/month";
import { TYPES, type Transaction, type TransactionEdit, type TransactionType } from "../api";
import type { EditOutcome } from "../hooks/useTransactions";
import { SPENDING_CATEGORIES, spendingKey, tagOf, type SpendingCategory } from "../logic/categories";
import { noteEdit, noteTooLong, typeEdit } from "../logic/edit";
import { Money } from "./Money";
import { TYPE_ICONS } from "./TypeIcon";

const NONE = "none";

/**
 * The Transaction's detail, in the side panel: its amount, and its type, Spending Category and Note to change. There is no form
 * and no Save: each change is sent at once, and the page offers Undo. A refusal shows inside the panel, which stays open.
 */
export function EditSheet({ tx, busy, toast, onChange, onClose }: { tx: Transaction; busy: boolean; toast: ReactNode; onChange(edit: TransactionEdit): Promise<EditOutcome>; onClose(): void }) {
  const { t, locale } = useI18n();
  const [refused, setRefused] = useState<EditOutcome | null>(null);
  const [text, setText] = useState<string | null>(null);
  const cancelled = useRef(false);
  const date = formatDay(tx.postedOn, locale);
  const expense = tx.type === "expense";
  const tooLong = text !== null && noteTooLong(text);

  async function send(edit: TransactionEdit | null) {
    if (!edit) return;
    setRefused(null);
    const outcome = await onChange(edit);
    if (outcome === "failed" || outcome === "note-too-long") setRefused(outcome);
  }

  function saveNote() {
    if (cancelled.current || text === null || tooLong) return;
    const edit = noteEdit(tx, text);
    setText(null);
    void send(edit);
  }

  function keys(event: KeyboardEvent) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    saveNote();
  }

  // Radix closes a Sheet on Escape from a capture listener on the document, which no handler on the field runs before; the window comes first.
  const editing = text !== null;
  useEffect(() => {
    if (!editing) return;
    const cancel = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      cancelled.current = true;
      setText(null);
    };
    window.addEventListener("keydown", cancel, true);
    return () => window.removeEventListener("keydown", cancel, true);
  }, [editing]);

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()} title={tx.description} subtitle={`${tx.sourceName} · ${date}`} closeLabel={t("app.close")}>
      <div className="flex flex-col gap-6">
        <Money tx={tx} size="lg" />
        <div className="flex flex-col gap-6">
          <div className="order-2 tablet:order-1">
            <Select
              label={t("tx.edit.type")}
              value={tx.type}
              disabled={busy}
              onValueChange={(v) => void send(typeEdit(tx, v as TransactionType))}
              options={TYPES.map((type) => {
                const Icon = TYPE_ICONS[type];
                return { value: type, label: t(`tx.type.${type}`), icon: <Icon aria-hidden className="size-4 text-text-muted" /> };
              })}
            />
          </div>
          <div className="order-1 tablet:order-2">
            <Select
              label={t("tx.edit.category")}
              value={expense ? (tx.spendingCategory ?? "other") : NONE}
              disabled={busy || !expense}
              hint={expense ? undefined : t("tx.edit.categoryNone")}
              onValueChange={(v) => void send({ spendingCategory: v as SpendingCategory })}
              options={expense
                ? SPENDING_CATEGORIES.map((id) => ({ value: id, label: t(spendingKey(id)), icon: <CategoryIcon category={tagOf(id)} size="sm" /> }))
                : [{ value: NONE, label: "—" }]}
            />
          </div>
        </div>
        <dl className="body flex flex-col gap-2 border-t border-border pt-4">
          <div className="flex justify-between gap-4">
            <dt className="text-text-muted">{t("tx.edit.source")}</dt>
            <dd className="text-right [overflow-wrap:anywhere]">{tx.sourceName}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-text-muted">{t("tx.edit.date")}</dt>
            <dd className="text-right">{date}</dd>
          </div>
          {editing ? (
            <div>
              <dt className="sr-only">{t("tx.edit.noteLabel")}</dt>
              <dd>
              <Input
                label={t("tx.edit.noteLabel")}
                autoFocus
                value={text}
                onChange={(e) => { setText(e.target.value); setRefused(null); }}
                onBlur={saveNote}
                onKeyDown={keys}
                hint={tx.installment ? t("tx.edit.noteAllParts") : undefined}
                error={tooLong ? t("tx.edit.noteTooLong") : undefined}
              />
              </dd>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-4">
              <dt className="text-text-muted">{t("tx.edit.noteLabel")}</dt>
              <dd className="flex min-w-0 items-center gap-2 text-right">
                <span className="[overflow-wrap:anywhere]">{tx.note ?? "—"}</span>
                <Button variant="ghost" size="sm" icon={Pencil} className="w-control-sm shrink-0 px-0" disabled={busy} onClick={() => { cancelled.current = false; setText(tx.note ?? ""); }}>
                  <span className="sr-only">{t("tx.edit.noteEdit")}</span>
                </Button>
              </dd>
            </div>
          )}
        </dl>
        {refused === "note-too-long" && <Banner tone="danger">{t("tx.edit.noteTooLong")}</Banner>}
        {refused === "failed" && <Banner tone="danger">{t("tx.edit.failed")}</Banner>}
        <p className="body text-text-muted">{t("tx.edit.live")}</p>
      </div>
      {toast}
    </Sheet>
  );
}
