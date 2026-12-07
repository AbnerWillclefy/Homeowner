import { Banner, Button, Input } from "@homeowner/bedrock";
import { useState, type FormEvent } from "react";
import { useI18n } from "../../../shared/i18n/I18nProvider";
import type { UnitKind } from "../api";
import type { CorrectOutcome } from "../hooks/useCorrectAmount";
import { amountToMilli } from "../logic/amountForm";
import { pantryFieldErrorKey } from "../logic/fieldError";

interface Props {
  kind: UnitKind;
  /** The field's starting text: the current amount, or empty. */
  initial: string;
  submit(amountMilli: number): Promise<CorrectOutcome>;
  /** `Cancelar`, shown inline on desktop; the phone's Sheet has its own close. */
  onCancel?(): void;
  /** The write took: close the form. */
  onDone(): void;
}

/**
 * One whole-number field in the item's unit (grams or units). It stays open until the write answers, shows the
 * reason inside itself and keeps the typed value when the write fails.
 */
export function AmountForm({ kind, initial, submit, onCancel, onDone }: Props) {
  const { t } = useI18n();
  const [text, setText] = useState(initial);
  const [code, setCode] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setFailed(false);
    const parsed = amountToMilli(text, kind);
    setCode("code" in parsed ? parsed.code : null);
    if ("code" in parsed) return;
    setSaving(true);
    const outcome = await submit(parsed.milli);
    setSaving(false);
    if (outcome.kind === "fields") setCode(outcome.fields.amountMilli ?? "invalid");
    else if (outcome.kind === "failed") setFailed(true);
    else onDone();
  }

  return (
    <form onSubmit={(e) => void send(e)} noValidate aria-label={t("pantry.history.form.title")} className="flex flex-col gap-4">
      <Input
        label={kind === "weight" ? t("pantry.history.form.weight") : t("pantry.history.form.count")}
        inputMode="numeric"
        placeholder={kind === "weight" ? "500" : "1"}
        value={text}
        onChange={(e) => setText(e.target.value)}
        error={code ? t(pantryFieldErrorKey("amountMilli", code)) : undefined}
        disabled={saving}
      />
      {failed && <Banner tone="danger">{t("pantry.history.failed")}</Banner>}
      <div className="flex gap-2">
        <Button type="submit" size="lg" loading={saving} className="flex-1">{t("pantry.history.save")}</Button>
        {onCancel && <Button type="button" variant="ghost" size="lg" disabled={saving} onClick={onCancel} className="flex-1">{t("pantry.form.cancel")}</Button>}
      </div>
    </form>
  );
}
