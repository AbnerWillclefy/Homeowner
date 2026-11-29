import { Button, Input, Row, Select, Sheet } from "@homeowner/bedrock";
import { Check, ChevronRight, SlidersHorizontal } from "lucide-react";
import { useId, useMemo, useRef } from "react";
import { useI18n } from "../../../shared/i18n";
import { RowTile } from "../../../shared/ui/RowTile";
import type { Home } from "../api/api";
import { useHomeSettingsForm } from "../hooks/useHomeSettingsForm";
import { browserTimezones } from "../logic/browserTimezones";
import { fieldErrorKey } from "../logic/fieldErrors";
import { timezoneOptions } from "../logic/timezones";
import { AllocationTimePicker } from "./AllocationTimePicker";

/** The most the API accepts for a name (`users.MaxNameLength`). */
const NAME_MAX = 40;

interface Props {
  home: Home;
  /** Puts a Home in the cache: the new value at once, the server's answer, or the old value back. */
  onShow(home: Home): void;
}

/**
 * The "Ajustes do lar" Row of the Home tab; it opens a Sheet with a form: the Home's name, the plan time and the time
 * zone, and "Salvar", which is off until something changed. Saving sends one `PUT /home`, closes the Sheet and a Toast
 * offers Desfazer, which writes the old values back (`settingsChange`). The API's field errors keep the Sheet open, each
 * on its field; any other refusal is the Toast's words. Any Resident can change them.
 */
export function HomeSettingsRow({ home, onShow }: Props) {
  const { t } = useI18n();
  const form = useHomeSettingsForm(home, onShow);
  const formId = useId();
  const openerRef = useRef<HTMLButtonElement>(null);
  const zones = useMemo(() => timezoneOptions(browserTimezones(), home.timezone).map((zone) => ({ value: zone, label: zone.replaceAll("_", " ") })), [home.timezone]);
  const errorFor = (field: string) => {
    const code = form.errors[field];
    return code ? t(fieldErrorKey(field, code)) : undefined;
  };

  return (
    <>
      <Row
        asChild
        className="my-0"
        leading={<RowTile icon={SlidersHorizontal} />}
        title={t("home.settings.card.title")}
        caption={t("home.settings.card.hint")}
        trailing={<ChevronRight size={20} aria-hidden="true" className="text-muted" />}
      >
        <button ref={openerRef} type="button" aria-haspopup="dialog" onClick={() => form.setOpen(true)} />
      </Row>
      <Sheet
        open={form.open}
        onOpenChange={form.setOpen}
        title={t("home.settings.card.title")}
        returnFocusRef={openerRef}
        closeLabel={t("home.settings.sheet.close")}
        dismissible={!form.saving}
        footer={
          <Button type="submit" form={formId} size="lg" className="w-full" icon={Check} loading={form.saving} disabled={!form.dirty}>
            {t("home.settings.save")}
          </Button>
        }
      >
        <form
          id={formId}
          noValidate
          className="flex flex-col gap-4 pb-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (form.dirty) void form.save();
          }}
        >
          <Input
            label={t("home.name.label")}
            value={form.draft.name}
            maxLength={NAME_MAX}
            placeholder={t("home.name.placeholder")}
            autoComplete="off"
            error={errorFor("name")}
            onChange={(event) => form.setField("name", event.target.value)}
          />
          <AllocationTimePicker
            label={t("home.allocationTime.label")}
            value={form.draft.allocationTime}
            onChange={(value) => form.setField("allocationTime", value)}
            hint={t("home.allocationTime.hint")}
            error={errorFor("allocationTime")}
          />
          <Select
            label={t("home.timezone.label")}
            options={zones}
            value={form.draft.timezone}
            onValueChange={(value) => form.setField("timezone", value)}
            error={errorFor("timezone")}
          />
        </form>
      </Sheet>
    </>
  );
}
