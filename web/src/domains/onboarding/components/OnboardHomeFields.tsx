import { Choice, ChoiceGroup, Input } from "@homeowner/bedrock";
import { House, UserPlus } from "lucide-react";
import { useEffect, useRef } from "react";
import { useI18n } from "../../../shared/i18n";
import { RowTile } from "../../../shared/ui/RowTile";
import { AllocationTimePicker } from "../../home/components/AllocationTimePicker";
import { fieldErrorKey } from "../../home/logic/fieldErrors";
import { cityOfZone } from "../../home/logic/timezones";
import type { HomeStart, useOnboardHome } from "../hooks/useOnboardHome";
import { revealAboveFoot } from "../logic/revealAboveFoot";

/** The first screen's body: create a Home or paste an Invite link, then that choice's fields. The Continue button is the layout's. */
export function OnboardHomeFields({ form }: { form: ReturnType<typeof useOnboardHome> }) {
  const { t } = useI18n();
  const error = (field: "name" | "allocationTime") => {
    const code = form.fieldErrors[field];
    return code ? t(fieldErrorKey(field, code)) : undefined;
  };
  const submit = (event: { preventDefault(): void }) => {
    event.preventDefault();
    form.submit();
  };
  const fields = useRef<HTMLFormElement>(null);
  // Once a submit is over, whether it was refused here or by the server. `pending` flips even when nothing is sent.
  useEffect(() => {
    if (!form.pending) revealAboveFoot(fields.current);
  }, [form.pending]);
  return (
    <>
      <ChoiceGroup label={t("onboarding.home.choice")} value={form.mode} onValueChange={(mode) => form.setMode(mode as HomeStart)}>
        <Choice value="create" label={t("onboarding.home.create")} hint={t("onboarding.home.create.hint")} leading={<RowTile icon={House} tone="brand" />} />
        <Choice value="join" label={t("onboarding.home.join")} hint={t("onboarding.home.join.hint")} leading={<RowTile icon={UserPlus} />} />
      </ChoiceGroup>
      {form.mode === "create" ? (
        <form ref={fields} noValidate onSubmit={submit} className="flex flex-col gap-4">
          <Input
            label={t("home.name.label")}
            value={form.name}
            placeholder={t("home.name.placeholder")}
            autoComplete="off"
            error={error("name")}
            onChange={(event) => form.changeName(event.target.value)}
          />
          <AllocationTimePicker
            label={t("home.allocationTime.label")}
            value={form.allocationTime}
            onChange={form.changeAllocationTime}
            error={error("allocationTime")}
            hint={t("onboarding.home.time.hint", { city: cityOfZone(form.timezone) })}
          />
          {form.fieldErrors["timezone"] && <p role="alert" className="my-0 text-danger">{t(fieldErrorKey("timezone", form.fieldErrors["timezone"]))}</p>}
        </form>
      ) : (
        <form ref={fields} noValidate onSubmit={submit}>
          <Input
            label={t("onboarding.home.link.label")}
            value={form.link}
            placeholder={t("onboarding.home.link.placeholder")}
            hint={t("onboarding.home.link.hint")}
            error={form.linkError ? t(form.linkError) : undefined}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            inputMode="url"
            onChange={(event) => form.changeLink(event.target.value)}
          />
        </form>
      )}
    </>
  );
}
