import { useState } from "react";
import { useNavigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { RANKING_NICKNAME_LINK_ID } from "../../../app/logic/meRows";
import { RANKING_PATH } from "../../../app/logic/routes";
import type { MessageKey } from "../../../shared/i18n";
import { useSubmitOnce } from "../../../shared/ui/useSubmitOnce";
import { useToast } from "../../../shared/ui/useToast";
import { useOnline } from "../../../shared/useOnline";
import { deleteNickname, putNickname, type PutNicknameResult } from "../api/api";
import { clearNickname, saveNickname } from "../api/cacheWrites";
import { checkNickname, nicknameLength, NICKNAME_MAX } from "../logic/nickname";

/** The words for each way a save can fail; the API's answer is shown by the field, the others as a general failure. */
const PROBLEM_KEY: Record<Exclude<PutNicknameResult["kind"], "ok">, MessageKey> = {
  nickname_too_short: "nickname.error.short",
  nickname_too_long: "nickname.error.long",
  nickname_invalid: "nickname.error.invalid",
  nickname_taken: "nickname.error.taken",
  offline: "nickname.error.failed",
  error: "nickname.error.failed",
  "not-signed-in": "nickname.error.failed",
};

const LENGTH_KEY = { short: "nickname.error.short", long: "nickname.error.long" } as const;

/** Where the screen returns: focus goes to the one way into this form, which exists in both states of the ranking. */
const BACK = { state: { focusId: RANKING_NICKNAME_LINK_ID } };

/**
 * The state of the nickname field, for joining and for renaming. The typed value is never reset by a failure. The
 * length is checked on every keystroke only to word the count and to disable Save; what the API answers (taken, a
 * character it refuses) is shown by the field and holds Save until the next edit, a failed send can be tried again.
 * A nickname is written to the caches only after the API confirmed it. Every write waits while one is in flight or
 * the browser is offline (`busy`).
 */
export function useNicknameForm(current: string | null) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();
  const online = useOnline();
  const [value, setValue] = useState(current ?? "");
  const [problem, setProblem] = useState<MessageKey | null>(null);
  // A failed opt-out says nothing about the typed nickname, so it is not the field's problem.
  const [leaveFailed, setLeaveFailed] = useState(false);

  const length = checkNickname(value);
  const lengthKey = length === "short" || length === "long" ? LENGTH_KEY[length] : null;
  const shown = problem ?? lengthKey;

  // A refusal holds Save until the next edit; a failed send (no answer) can be tried again at once.
  const refused = problem !== null && problem !== "nickname.error.failed";
  const save = useSubmitOnce(async () => {
    if (length !== "ok" || refused || !online) return;
    const result = await putNickname(value.trim());
    if (result.kind === "ok") {
      await saveNickname(queryClient, result.nickname);
      void navigate(RANKING_PATH, BACK);
      return;
    }
    setProblem(PROBLEM_KEY[result.kind]);
  });

  const leave = useSubmitOnce(async () => {
    if (!online) return;
    setLeaveFailed(false);
    const result = await deleteNickname();
    if (result.kind === "ok") {
      await clearNickname(queryClient);
      toast.show({ tone: "success", messageKey: "ranking.left" });
      void navigate(RANKING_PATH, BACK);
      return;
    }
    setLeaveFailed(true);
  });

  const busy = save.pending || leave.pending || !online;
  return {
    value,
    change(next: string) {
      setValue(next);
      setProblem(null);
      setLeaveFailed(false);
    },
    leaveFailed,
    count: nicknameLength(value),
    max: NICKNAME_MAX,
    /** What to tell the person, if anything: the API's answer, else the length check. */
    problem: shown,
    /** Save waits for a nickname of the right length, for the next edit after a refusal, and while busy. */
    canSave: length === "ok" && !refused && !busy,
    saving: save.pending,
    leaving: leave.pending,
    offline: !online,
    busy,
    submit() {
      void save.run();
    },
    leave() {
      void leave.run();
    },
  };
}
