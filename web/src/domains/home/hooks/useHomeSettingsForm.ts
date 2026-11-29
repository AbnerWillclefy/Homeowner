import { useState } from "react";
import { useSubmitOnce } from "../../../shared/ui/useSubmitOnce";
import { useUndoable } from "../../../shared/undo/useUndoable";
import { updateHome, type FieldCodes, type Home } from "../api/api";
import { settingsChange } from "../logic/settingsChange";
import { draftOf, isDirty, settingsOfDraft, type Draft } from "../logic/settingsDraft";

/**
 * The state of the Home settings Sheet: a draft of the three fields, taken from the Home each time it opens. `save`
 * sends one `PUT /home` through `undoableChange` (the Toast offers Desfazer) and closes the Sheet; the API's field
 * errors keep it open, each on its field, and any other failure keeps it open with the Toast's words.
 * `onShow` puts a Home in the cache: the new values at once, the server's answer, or the old values back.
 */
export function useHomeSettingsForm(home: Home, onShow: (home: Home) => void) {
  const { undoableChange } = useUndoable();
  const [open, setOpenState] = useState(false);
  const [draft, setDraft] = useState<Draft>(() => draftOf(home));
  const [errors, setErrors] = useState<FieldCodes>({});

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
    setErrors({});
    const change = settingsChange(home, settingsOfDraft(draft), { update: updateHome, show: onShow });
    // The Toast could not be reached behind the modal Sheet, so a saved Sheet closes; a refused one stays.
    await undoableChange(change);
    if (change.outcome === "ok") setOpenState(false);
    else if (change.outcome === "invalid") setErrors(change.fields);
  });

  return { open, setOpen, draft, setField, errors, saving, dirty: isDirty(home, draft), save };
}
