import { Button, Field, fieldClass, Input, Row, Sheet } from "@homeowner/bedrock";
import { Check, ChevronLeft, ChevronRight, SlidersHorizontal } from "lucide-react";
import { useId, useRef, useState } from "react";
import { useI18n } from "../../../shared/i18n";
import { RowTile } from "../../../shared/ui/RowTile";
import type { Home } from "../api/api";
import { useHomeSettingsForm } from "../hooks/useHomeSettingsForm";
import { fieldErrorKey } from "../logic/fieldErrors";
import { zoneLabel } from "../logic/timezones";
import { AllocationTimePicker } from "./AllocationTimePicker";
import { TimezoneList } from "./TimezoneList";

interface Props {
  home: Home;
  /** Puts a Home in the cache: the new value at once, the server's answer, or the old value back. */
  onShow(home: Home): void;
  /** The Home on screen is no longer the caller's: read the real one. */
  onMoved(): void;
}

/**
 * The "Ajustes do lar" Row of the Home tab; it opens a Sheet with a form: the Home's name, the plan time and the time
 * zone, and "Salvar", which is off until something changed and while the name is
 * over its limit (the field says so as it is typed). Saving sends one `PUT /home`, closes the Sheet and a Toast
 * offers Desfazer, which writes the old values back (`settingsChange`). The API's field errors keep the Sheet open, each
 * on its field; a Home that is no longer the caller's closes it and `onMoved` reads the real one; any
 * other refusal is the Toast's words. Any Resident can change them.
 * The time zone is chosen in a step of the same Sheet (`TimezoneList`), which goes back to the form.
 */
export function HomeSettingsRow({ home, onShow, onMoved }: Props) {
  const { t, locale } = useI18n();
  const form = useHomeSettingsForm(home, onShow, onMoved);
  const formId = useId();
  const openerRef = useRef<HTMLButtonElement>(null);
  // "back" is the form again after the zone step: focus returns to the zone field.
  const [step, setStep] = useState<"form" | "zone" | "back">("form");
  const zoneId = useId();
  const errorFor = (field: string) => {
    const code = form.errors[field];
    return code ? t(fieldErrorKey(field, code)) : undefined;
  };

  const openForm = () => {
    setStep("form");
    form.setOpen(true);
  };
  const choosingZone = step === "zone";

  return (
    <>
      <Row
        asChild
        className="my-0"
        leading={<RowTile icon={SlidersHorizontal} />}
        title={t("home.settings.card.title")}
        caption={t("home.settings.card.hint")}
        trailing={<ChevronRight size={20} aria-hidden="true" className="text-text-muted" />}
      >
        <button ref={openerRef} type="button" aria-haspopup="dialog" onClick={openForm} />
      </Row>
      <Sheet
        open={form.open}
        onOpenChange={form.setOpen}
        title={t(choosingZone ? "home.timezone.label" : "home.settings.card.title")}
        size={choosingZone ? "full" : "auto"}
        leading={
          choosingZone && (
            <Button variant="secondary" size="sm" className="size-control-sm! shrink-0 rounded-full bg-surface-hover px-0 border-transparent" autoFocus onClick={() => setStep("back")}>
              <ChevronLeft className="size-4" aria-hidden />
              <span className="sr-only">{t("home.timezone.back")}</span>
            </Button>
          )
        }
        returnFocusRef={openerRef}
        closeLabel={t("home.settings.sheet.close")}
        dismissible={!form.saving}
        footer={
          !choosingZone && (
            <Button type="submit" form={formId} size="lg" className="w-full" icon={Check} loading={form.saving} disabled={!form.canSave}>
              {t("home.settings.save")}
            </Button>
          )
        }
      >
        {choosingZone ? (
          <TimezoneList
            saved={home.timezone}
            value={form.draft.timezone}
            onPick={(zone) => {
              form.setField("timezone", zone);
              setStep("back");
            }}
          />
        ) : (
          <form
            id={formId}
            noValidate
            className="flex flex-col gap-4 pb-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (form.canSave) void form.save();
            }}
          >
            <Input
              label={t("home.name.label")}
              value={form.draft.name}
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
            <Field label={t("home.timezone.label")} error={errorFor("timezone")}>
              {/* A button is named by its content too, and takes no aria-invalid: the error is its description. */}
              {({ "aria-invalid": _invalid, "aria-labelledby": labelId, ...control }) => (
                <button
                  {...control}
                  type="button"
                  aria-labelledby={`${labelId} ${zoneId}`}
                  autoFocus={step === "back"}
                  onClick={() => setStep("zone")}
                  className={`${fieldClass(!!form.errors["timezone"])} flex h-auto! min-h-12 items-center justify-between gap-2 py-2 text-left`}
                >
                  <span id={zoneId}>{zoneLabel(form.draft.timezone, locale)}</span>
                  <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-text-muted" />
                </button>
              )}
            </Field>
          </form>
        )}
      </Sheet>
    </>
  );
}
