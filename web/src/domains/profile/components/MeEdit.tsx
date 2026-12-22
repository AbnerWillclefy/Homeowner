import { Button, Input, PageHeader } from "@homeowner/bedrock";
import type { FormEvent } from "react";
import { ME_HEADER_LINK_ID } from "../../../app/logic/meRows";
import { useShell } from "../../../app/components/ShellContext";
import { ME_PATH } from "../../../app/logic/routes";
import { useI18n } from "../../../shared/i18n";
import { BackLink } from "../../../shared/ui/BackLink";
import { usePhotoUpload } from "../hooks/usePhotoUpload";
import { useNameForm } from "../hooks/useNameForm";
import type { Me } from "../../auth/api/meApi";
import { MeLoadFailed } from "./MeLoadFailed";
import { PhotoPicker } from "./PhotoPicker";

function NameForm({ me }: { me: Me }) {
  const { t } = useI18n();
  const photo = usePhotoUpload();
  const form = useNameForm(me.displayName ?? "", photo.save);

  function submit(event: FormEvent) {
    event.preventDefault();
    form.submit();
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-1 flex-col gap-6">
      <PhotoPicker me={me} photo={{ ...photo, busy: photo.busy || form.saving }} />
      {/* No maxLength on purpose: a paste over the limit must show the message, not be cut silently. */}
      <Input
        label={t("me.edit.nameLabel")}
        // The count is not announced on every key: the error message is the live part.
        labelEnd={t("me.edit.counter", { count: form.count, max: form.max })}
        hint={t("me.edit.nameHint")}
        error={form.problem === null ? undefined : t(form.problem, { max: form.max })}
        type="text"
        autoComplete="name"
        value={form.value}
        onChange={(event) => form.change(event.target.value)}
      />
      <div className="mt-auto">
        <Button type="submit" size="lg" className="w-full" disabled={!form.canSave || (photo.busy && !form.saving)} loading={form.saving}>
          {t("me.edit.save")}
        </Button>
      </div>
    </form>
  );
}

/**
 * The edit screen under Me, "Nome e foto": a route, not a dialog. Back returns to Me (focus on the person's row)
 * and discards what was typed and any picked photo (there is no "unsaved changes" prompt). It edits the photo and
 * the display name; its one Salvar sends a pending photo first, then the name.
 */
export function MeEdit() {
  const { t } = useI18n();
  const { me } = useShell();
  // min-h fills the screen inside the frame's safe-area padding (this page draws no tab bar), so Salvar sits at the foot as the artboard draws it.
  return (
    <div className="flex min-h-[calc(100dvh-env(safe-area-inset-top)-env(safe-area-inset-bottom))] flex-col gap-6 pb-8">
      <div>
        <BackLink to={ME_PATH} label={t("me.edit.back")} focusId={ME_HEADER_LINK_ID} />
        <PageHeader title={t("me.edit.heading")} />
      </div>
      {me.state.kind === "ready" && <NameForm me={me.state.me} />}
      {me.state.kind === "loading" && <p role="status" className="my-2">{t("profile.loading")}</p>}
      {me.state.kind === "failed" && <MeLoadFailed className="items-start" />}
    </div>
  );
}
