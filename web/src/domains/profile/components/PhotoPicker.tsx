import { Button } from "@homeowner/bedrock";
import { Camera, Trash2 } from "lucide-react";
import type { ChangeEvent } from "react";
import { useI18n } from "../../../shared/i18n";
import { FormError } from "../../../shared/ui/FormError";
import type { Me } from "../../auth/api/meApi";
import { Avatar } from "../../residents/components/Avatar";
import type { AvatarSource } from "../../residents/logic/avatarView";
import { usePhotoUpload } from "../hooks/usePhotoUpload";

const FORM = "me-photo";
const LABEL_ID = "me-photo-label";
const HINT_ID = "me-photo-hint";

interface ChooseProps {
  label: string;
  disabled: boolean;
  /** The id of the hint to read with the button, or undefined when no hint is on screen. */
  describedBy?: string;
  onFile: (file: File) => void;
}

/** A styled `<label>` around a visually hidden file input: on iOS it offers the camera and the library. */
function ChooseButton({ label, disabled, describedBy, onFile }: ChooseProps) {
  function change(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Clear the input so choosing the same file again still fires `change`.
    event.target.value = "";
    if (file !== undefined) onFile(file);
  }
  return (
    <Button asChild variant="secondary" size="lg">
      <label
        className={`mt-0 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus ${
          disabled ? "cursor-not-allowed border-dashed text-text-muted" : "cursor-pointer"
        }`}
      >
        <Camera aria-hidden="true" size={16} />
        {label}
        <input
          type="file"
          accept="image/*"
          className="sr-only"
          disabled={disabled}
          aria-describedby={describedBy}
          onChange={change}
        />
      </label>
    </Button>
  );
}

function Preview({ resident, caption }: { resident: AvatarSource; caption: string }) {
  return (
    <figure className="m-0 flex flex-col items-center gap-2">
      <div className="flex items-end gap-4">
        {(["lg", "md"] as const).map((size) => (
          <Avatar key={size} size={size} resident={resident} />
        ))}
      </div>
      <figcaption className="text-sm font-semibold text-text-muted">{caption}</figcaption>
    </figure>
  );
}

/**
 * The photo area of the edit screen. With nothing picked: the current picture beside "Escolher foto" (and "Remover
 * foto" when there is a photo). Once a file is picked: a preview at the Me size and the list size, and Save. There is
 * no crop editor; the app crops the centre to a square. Nothing is sent before Save.
 */
export function PhotoPicker({ me }: { me: Me }) {
  const { t } = useI18n();
  const photo = usePhotoUpload();
  const { preview, message } = photo;
  const shown = (photoUrl: string | null): AvatarSource => ({ initials: me.initials, avatarTone: me.avatarTone, photoUrl });
  const picked = preview !== null;
  // The hint says what a photo does, so it shows once there is one to talk about.
  const hint = picked || me.photoUrl !== null;
  const choose = (
    <ChooseButton
      label={t(!picked && me.photoUrl === null ? "me.photo.choose" : "me.photo.another")}
      disabled={photo.busy}
      describedBy={hint ? HINT_ID : undefined}
      onFile={photo.choose}
    />
  );

  return (
    <section aria-labelledby={LABEL_ID} className="flex flex-col">
      <p id={LABEL_ID} className="sr-only">
        {t("me.photo.label")}
      </p>

      {picked ? (
        <div className="flex flex-col items-center gap-3 text-center">
          <Preview resident={shown(preview.previewUrl)} caption={t("me.photo.previewCaption")} />
          {photo.preparing && <p role="status" className="my-0 text-text-muted">{t("me.photo.preparing")}</p>}
          <div className="flex flex-wrap items-center justify-center gap-3">
            {choose}
            <Button size="lg" loading={photo.saving} disabled={photo.busy && !photo.saving} onClick={photo.save}>
              {t(photo.failed ? "me.photo.retry" : "me.photo.save")}
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-4">
            <Avatar size="lg" resident={shown(me.photoUrl)} />
            {choose}
            {me.photoUrl !== null && (
              <Button variant="secondary" size="lg" icon={Trash2} className="text-danger" loading={photo.removing} disabled={photo.busy && !photo.removing} onClick={photo.remove}>
                {t("me.photo.remove")}
              </Button>
            )}
          </div>
          {photo.preparing && <p role="status" className="mt-3 mb-0 text-text-muted">{t("me.photo.preparing")}</p>}
        </>
      )}

      {hint && (
        <p id={HINT_ID} className="caption mt-3 mb-0 text-text-muted">
          {t("me.photo.hint")}
        </p>
      )}
      <FormError form={FORM}>{message !== null && t(message)}</FormError>
    </section>
  );
}
