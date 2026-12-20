import { useMemo, useState } from "react";
import { proposeChores } from "../api/api";
import { createChore, type Chore, type Failure } from "../../chores/api/api";
import type { FieldCodes } from "../../home/api/api";
import { useI18n } from "../../../shared/i18n";
import { guardOnce } from "../../../shared/ui/guardOnce";
import { useStableHandlers } from "../../../shared/ui/useStableHandlers";
import { useSubmitOnce } from "../../../shared/ui/useSubmitOnce";
import { initialAnswers, toRequestBody, type AnswersState } from "../logic/answers";
import { afterQuestions, checkedItems, itemsFromProposals, type ReviewItem, type Reviewed } from "../logic/review";
import { saveReviewed, unsaved } from "../logic/saveReviewed";

export type Step = "questions" | "review";

/** What the questionnaire step is doing. A failure keeps the typed answers. */
export type SuggestStatus =
  | { kind: "idle" }
  | { kind: "working" }
  /** Changed answers would discard what was unchecked; waiting for the Resident to say so. */
  | { kind: "confirming" }
  | { kind: "invalid"; fields: FieldCodes }
  | { kind: "failed"; reason: Failure["kind"] };

/** What saving the review did. `partial` and `failed` keep the unsaved items on screen for a retry. */
export type SaveStatus =
  | { kind: "idle" }
  | { kind: "saving" }
  /** Every checked item is saved: how many were created in all. */
  | { kind: "saved"; count: number }
  /** Some saved (`saved` in all), some did not: the names of those that did not. */
  | { kind: "partial"; saved: number; names: string[] }
  /** Nothing saved: the connection, the session or the server. */
  | { kind: "failed"; reason: Failure["kind"] }
  /** Nothing saved, and every item was refused as invalid; the items show why. */
  | { kind: "refused" };

interface Handlers {
  /** A Chore was created: the Chores list takes it in. */
  onCreated(chore: Chore): void;
  /** The Chores the Home has now; suggestions that match one start unchecked. */
  existing: readonly Chore[];
}

/**
 * The Catalog questions, then the review, then one `POST /home/chores` per checked Chore. Proposals are advice:
 * nothing is written until the last step. After a partial failure the items that saved and the unchecked ones leave
 * the list, so Retry only sends the ones that did not save.
 */
export function useCatalogFlow({ onCreated, existing }: Handlers) {
  const { t } = useI18n();
  const [step, setStep] = useState<Step>("questions");
  const [answers, setAnswersState] = useState<AnswersState>(initialAnswers);
  const [suggest, setSuggest] = useState<SuggestStatus>({ kind: "idle" });
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [reviewed, setReviewed] = useState<Reviewed | null>(null);
  const [itemErrors, setItemErrors] = useState<Record<number, FieldCodes>>({});
  const [save, setSave] = useState<SaveStatus>({ kind: "idle" });
  // How many were created by earlier attempts, so the last one reports the whole total.
  const [alreadySaved, setAlreadySaved] = useState(0);

  function setAnswers(next: AnswersState) {
    setAnswersState(next);
    setSuggest((current) => (current.kind === "working" ? current : { kind: "idle" }));
  }

  // Guarded, so a double Enter on the questionnaire asks the Catalog once.
  const { run: propose } = useSubmitOnce(async (key: string) => {
    setSuggest({ kind: "working" });
    const result = await proposeChores(toRequestBody(answers));
    if (result.kind === "ok") {
      setItems(itemsFromProposals(result.proposals, t, existing));
      setReviewed({ proposedFor: key, edited: false });
      setItemErrors({});
      setSave({ kind: "idle" });
      setAlreadySaved(0);
      setSuggest({ kind: "idle" });
      setStep("review");
    } else if (result.kind === "invalid") {
      setSuggest({ kind: "invalid", fields: result.fields });
    } else {
      setSuggest({ kind: "failed", reason: result.kind });
    }
  });

  /** Continue from the questionnaire: keep the reviewed list, ask before discarding edits, or propose. */
  function continueFromQuestions() {
    if (suggest.kind === "working") return;
    const key = JSON.stringify(toRequestBody(answers));
    const next = afterQuestions(key, reviewed);
    if (next === "review") setStep("review");
    else if (next === "confirm") setSuggest({ kind: "confirming" });
    else void propose(key);
  }

  function confirmRegenerate() {
    void propose(JSON.stringify(toRequestBody(answers)));
  }

  function cancelRegenerate() {
    setSuggest({ kind: "idle" });
  }

  function changeItems(next: ReviewItem[]) {
    setItems(next);
    setReviewed((current) => (current ? { ...current, edited: true } : current));
  }

  const stable = useStableHandlers({ getItems: () => items, getSaved: () => alreadySaved, onCreated });
  // The guard ignores a second tap in the same tick; a finished save re-arms it, so Retry sends again.
  const submit = useMemo(
    () =>
      guardOnce(async () => {
        const current = checkedItems(stable.getItems());
        setSave({ kind: "saving" });
        const report = await saveReviewed(current, createChore);
        for (const { chore } of report.saved) stable.onCreated(chore);
        const total = stable.getSaved() + report.saved.length;
        setAlreadySaved(total);
        if (report.failed.length === 0) return setSave({ kind: "saved", count: total });
        const rest = unsaved(current, report);
        setItems(rest.items);
        setItemErrors(rest.errors);
        const kinds = report.failed.map((f) => f.result.kind);
        if (total > 0) setSave({ kind: "partial", saved: total, names: rest.items.map((item) => item.form.name) });
        else if (kinds.every((kind) => kind === "invalid")) setSave({ kind: "refused" });
        else setSave({ kind: "failed", reason: kinds.find((kind) => kind === "offline" || kind === "not-signed-in") ?? "error" });
      }),
    [stable],
  );

  return {
    step,
    setStep,
    answers,
    setAnswers,
    suggest,
    continueFromQuestions,
    confirmRegenerate,
    cancelRegenerate,
    items,
    itemErrors,
    changeItems,
    save,
    /** Something saved: going back to the questions would propose the saved Chores again. */
    committed: alreadySaved > 0,
    submit: () => submit(),
  };
}
