import { Banner, Button, Input } from "@homeowner/bedrock";
import { useState, type FormEvent } from "react";
import { useI18n } from "../../../shared/i18n/I18nProvider";
import { formatDay } from "../../../shared/month/month";
import type { RanOutOutcome } from "../hooks/usePantry";
import { pantryFieldErrorKey } from "../logic/fieldError";
import { ranOutDayError } from "../logic/itemDetail";

interface Props {
  /** The day the field starts on: today, or the current run-out's day. */
  initial: string;
  bounds: { min: string | null; max: string };
  submit(on: string): Promise<RanOutOutcome>;
  /** `changed`: the write took, or the item moved on without it, so the sheet's controls are about to change. */
  onClose(changed: boolean): void;
}

/**
 * The day an item ran out, between the day after its latest purchase and today. It stays open until the write answers,
 * shows the reason inside itself and keeps the typed day when the write fails; a 409 means another device changed the item.
 */
export function RanOutDateForm({ initial, bounds, submit, onClose }: Props) {
  const { t, locale } = useI18n();
  const [on, setOn] = useState(initial);
  const [code, setCode] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setFailed(false);
    const local = ranOutDayError(on, bounds);
    setCode(local);
    if (local) return;
    setSaving(true);
    const outcome = await submit(on);
    setSaving(false);
    if (outcome.kind === "fields") setCode(outcome.fields.on ?? "invalid");
    else if (outcome.kind === "failed") setFailed(true);
    else onClose(true);
  }

  return (
    <form onSubmit={(e) => void send(e)} noValidate className="flex flex-col gap-4">
      <Input
        label={t("pantry.ranOut.dateLabel")}
        type="date"
        min={bounds.min ?? undefined}
        max={bounds.max}
        value={on}
        onChange={(e) => setOn(e.target.value)}
        hint={bounds.min ? t("pantry.ranOut.range", { from: formatDay(bounds.min, locale) }) : t("pantry.ranOut.rangeAny")}
        error={code ? t(pantryFieldErrorKey("on", code)) : undefined}
        disabled={saving}
      />
      {failed && <Banner tone="danger">{t("pantry.failed")}</Banner>}
      <div className="flex gap-2">
        <Button type="submit" size="lg" loading={saving} className="flex-1">{t("pantry.ranOut.confirm")}</Button>
        <Button type="button" variant="ghost" size="lg" disabled={saving} onClick={() => onClose(false)} className="flex-1">{t("pantry.form.cancel")}</Button>
      </div>
    </form>
  );
}
