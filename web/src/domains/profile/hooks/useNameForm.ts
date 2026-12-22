import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ME_HEADER_LINK_ID } from "../../../app/logic/meRows";
import { ME_PATH } from "../../../app/logic/routes";
import type { MessageKey } from "../../../shared/i18n";
import { useGoUp } from "../../../shared/navigation/GoUp";
import { useSubmitOnce } from "../../../shared/ui/useSubmitOnce";
import { setName, type SetNameResult } from "../api/api";
import { saveMe } from "../api/cacheWrites";
import { checkName, NAME_MAX, type NameCheck } from "../logic/nameRules";

/** The words for each way a save can fail; `ok` has none. */
const PROBLEM_KEY: Record<Exclude<SetNameResult["kind"], "ok">, MessageKey> = {
  too_long: "profile.name.tooLong",
  invalid: "profile.name.invalid",
  offline: "profile.name.offline",
  error: "profile.name.error",
  "not-signed-in": "profile.name.notSignedIn",
};

/**
 * The state of the name field on the edit screen. The typed value is never reset by a failure, so a retry sends
 * exactly what was typed. The length is checked on every keystroke with the server's own rule, so a name that is
 * too long is stopped before any request; the API's `too_long` and `invalid` answers are shown the same way.
 * On success the User the API answered goes into the `me` cache (so the Me header changes with no reload),
 * the Residents are marked stale (the name is shown to housemates) and the screen returns to Me.
 * Saving first sends a pending photo (`savePhoto`, true when none is left pending); if that fails the name is not
 * sent and the photo's own message stays on screen.
 */
export function useNameForm(initial: string, savePhoto: () => Promise<boolean>) {
  const queryClient = useQueryClient();
  const goUp = useGoUp();
  const [value, setValue] = useState(initial);
  const [problem, setProblem] = useState<MessageKey | null>(null);

  const check: NameCheck = checkName(value);
  const tooLong = check.kind === "too_long";

  const save = useSubmitOnce(async () => {
    if (check.kind === "too_long") return;
    if (!(await savePhoto())) return;
    const result = await setName(check.kind === "ok" ? check.name : null);
    if (result.kind === "ok") {
      await saveMe(queryClient, result.me);
      goUp(ME_PATH, ME_HEADER_LINK_ID);
      return;
    }
    setProblem(PROBLEM_KEY[result.kind]);
  });

  return {
    value,
    change(next: string) {
      setValue(next);
      setProblem(null);
    },
    count: check.count,
    max: NAME_MAX,
    /** What to tell the person, if anything: the local length check first, then the API's answer. */
    problem: tooLong ? PROBLEM_KEY.too_long : problem,
    canSave: !tooLong,
    saving: save.pending,
    submit() {
      void save.run();
    },
  };
}
