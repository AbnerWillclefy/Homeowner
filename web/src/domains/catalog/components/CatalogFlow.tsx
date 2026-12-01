import { useEffect, useRef, type FormEvent } from "react";
import type { Chore } from "../../chores/api/api";
import { AppDialog } from "../../../shared/ui/AppDialog";
import { Button } from "../../../shared/ui/Button";
import { ButtonRow } from "../../../shared/ui/ButtonRow";
import { useI18n, type MessageKey } from "../../../shared/i18n";
import { useCatalogFlow, type SaveStatus, type SuggestStatus } from "../hooks/useCatalogFlow";
import { Questionnaire } from "./Questionnaire";
import { ReviewList } from "./ReviewList";

interface Props {
  /** A Chore was created: the Chores list takes it in. */
  onCreated(chore: Chore): void;
  /** Every kept Chore is saved. `count` is how many were created in all. */
  onDone(count: number): void;
  onClose(): void;
}

const SUGGEST_FAILURE_KEY = {
  offline: "catalog.questions.offline",
  error: "catalog.questions.error",
  "not-signed-in": "chores.notSignedIn",
} as const satisfies Record<Extract<SuggestStatus, { kind: "failed" }>["reason"], MessageKey>;

const SAVE_FAILURE_KEY = {
  offline: "catalog.save.offline",
  error: "catalog.save.error",
  "not-signed-in": "chores.notSignedIn",
} as const satisfies Record<Extract<SaveStatus, { kind: "failed" }>["reason"], MessageKey>;

/**
 * The Catalog's questions, then the suggested Chores to review, in a near-full-height dialog over the Chores tab.
 * Saving creates each kept Chore one by one. If some fail, the dialog stays on the review with only those, says
 * which, and "Tentar de novo" sends just them: the Chores that saved are already in the list.
 */
export function CatalogFlow({ onCreated, onDone, onClose }: Props) {
  const { t } = useI18n();
  const flow = useCatalogFlow({ onCreated, onDone });
  const { step, suggest, save } = flow;
  const working = suggest.kind === "working";
  const saving = save.kind === "saving";
  const arrived = useRef(false);
  const reviewRef = useRef<HTMLDivElement>(null);

  // Landing on the review, the reader should hear it, not the dialog's old title.
  useEffect(() => {
    if (arrived.current && step === "review") reviewRef.current?.querySelector("h2")?.focus();
    arrived.current = true;
  }, [step]);

  const onQuestions = (event: FormEvent) => {
    event.preventDefault();
    flow.continueFromQuestions();
  };

  const retrying = save.kind === "partial" || save.kind === "failed" || save.kind === "refused";

  return (
    <AppDialog
      size="sheet"
      title={t("chores.catalog.heading")}
      dismissible={!saving && !working}
      onDismiss={onClose}
      footer={
        step === "questions" ? (
          suggest.kind === "confirming" ? (
            <ButtonRow
              start={
                <Button variant="secondary" onClick={flow.cancelRegenerate}>
                  {t("catalog.regenerate.cancel")}
                </Button>
              }
              end={<Button onClick={flow.confirmRegenerate}>{t("catalog.regenerate.confirm")}</Button>}
            />
          ) : (
            <ButtonRow
              start={
                <Button variant="secondary" disabled={working} onClick={onClose}>
                  {t("chores.form.cancel")}
                </Button>
              }
              end={
                <Button pending={working} onClick={flow.continueFromQuestions}>
                  {t("catalog.questions.submit")}
                </Button>
              }
            />
          )
        ) : (
          <ButtonRow
            start={
              <Button variant="secondary" disabled={saving || flow.committed} onClick={() => flow.setStep("questions")}>
                {t("home.create.back")}
              </Button>
            }
            end={
              <Button pending={saving} disabled={flow.items.length === 0} onClick={() => void flow.submit()}>
                {retrying ? t("chores.retry") : t("catalog.review.submit", { count: flow.items.length })}
              </Button>
            }
          />
        )
      }
    >
      {step === "questions" ? (
        <form onSubmit={onQuestions} noValidate className="mt-6">
          <h2>{t("catalog.questions.heading")}</h2>
          <Questionnaire
            idPrefix="catalog-questions"
            value={flow.answers}
            onChange={flow.setAnswers}
            errors={suggest.kind === "invalid" ? suggest.fields : {}}
            disabled={working}
          />
          {suggest.kind === "invalid" && (
            <p role="alert" className="my-2 text-danger">
              {t("catalog.questions.invalid")}
            </p>
          )}
          {suggest.kind === "failed" && (
            <p role="alert" className="my-2 text-danger">
              {t(SUGGEST_FAILURE_KEY[suggest.reason])}
            </p>
          )}
          {suggest.kind === "confirming" && <p role="alert" className="my-2">{t("catalog.regenerate.prompt")}</p>}
        </form>
      ) : (
        <div ref={reviewRef} className="mt-6">
          <ReviewList
            items={flow.items}
            errors={flow.itemErrors}
            tooMany={false}
            onChange={flow.changeItems}
            disabled={saving}
          />
          {save.kind === "partial" && (
            <p role="alert" className="my-2 text-danger">
              {t("catalog.save.partial", { count: save.names.length, names: save.names.join(", ") })}
            </p>
          )}
          {save.kind === "failed" && (
            <p role="alert" className="my-2 text-danger">
              {t(SAVE_FAILURE_KEY[save.reason])}
            </p>
          )}
          {save.kind === "refused" && (
            <p role="alert" className="my-2 text-danger">
              {t("catalog.save.refused")}
            </p>
          )}
        </div>
      )}
    </AppDialog>
  );
}
