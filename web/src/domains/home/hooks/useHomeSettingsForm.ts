import { useState } from "react";
import { useSubmitOnce } from "../../../shared/ui/useSubmitOnce";
import { useUndoable } from "../../../shared/undo/useUndoable";
import { checkName } from "../../profile/logic/nameRules";
import { updateHome, type FieldCodes, type Home, type HomeSettings } from "../api/api";
import { settingsChange } from "../logic/settingsChange";
import { draftOf, isDirty, settingsOfDraft, type Draft } from "../logic/settingsDraft";

/**
 * The state of the Home settings Sheet: a draft of the three fields, taken from the Home each time it opens. `save`
 * sends one `PUT /home` through `undoableChange` (the Toast offers Desfazer) and closes the Sheet; the API's field
 * errors keep it open, each on its field; a Home that is no
 * longer the caller's closes it and calls `onMoved`; and any other failure keeps it open with the Toast's words. A name over the
 * limit is shown as typed and is not sent.
 * `onShow` puts a Home in the cache: the new values at once, the server's answer, or the old values back.
 */
export function useHomeSettingsForm(home: Home, onShow: (home: Home) => void, onMoved: () => void) {
  const { undoableChange } = useUndoable();
  const [open, setOpenState] = useState(false);
  const [draft, setDraft] = useState<Draft>(() => draftOf(home));
  const [errors, setErrors] = useState<FieldCodes>({});

  const tooLong = checkName(draft.name).kind === "too_long";
  const canSave = isDirty(home, draft) && !tooLong;

  const setOpen = (next: boolean) => {
    if (next) {
      setDraft(draftOf(home));
      setErrors({});
    }
    setOpenState(next);
  };
  const setField = (field: keyof Draft, value: string) => {
    setDraft((current) => ({ ...current, [field]: value }));
    setErrors(({ [field]: _gone, ...rest }) => rest);
  };

  const { run: save, pending: saving } = useSubmitOnce(async () => {
    if (tooLong) return;
    setErrors({});
    const update = (settings: HomeSettings) => updateHome(home.id, settings);
    const change = settingsChange(home, settingsOfDraft(draft), { update, show: onShow, moved: onMoved });
    // The Toast could not be reached behind the modal Sheet, so a saved Sheet closes, and so does one whose
    // Home is no longer the caller's; any other refusal stays.
    await undoableChange(change);
    if (change.outcome === "ok" || change.outcome === "moved") setOpenState(false);
    else if (change.outcome === "invalid") setErrors(change.fields);
  });

  return { open, setOpen, draft, setField, errors: tooLong ? { ...errors, name: "too_long" } : errors, saving, canSave, save };
}
