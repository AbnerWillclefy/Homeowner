import { useEffect, useMemo, useRef, type FormEvent } from "react";
import type { Home } from "../api/api";
import { Questionnaire } from "../../catalog/components/Questionnaire";
import { ReviewList } from "../../catalog/components/ReviewList";
import { ButtonRow } from "../../../shared/ui/ButtonRow";
import { useI18n, type MessageKey } from "../../../shared/i18n";
import { Button } from "../../../shared/ui/Button";
import { DEFAULT_ALLOCATION_TIME } from "../logic/allocationTimes";
import { browserTimezone, browserTimezones } from "../logic/browserTimezones";
import { SAVE_FAILURE_KEY } from "../logic/failureMessages";
import { HomeFields } from "./HomeFields";
import { defaultTimezone, timezoneOptions } from "../logic/timezones";
import { useCreateHomeFlow, type Step } from "../hooks/useCreateHomeFlow";

interface Props {
  onSaved(home: Home): void;
  /** The person already had a Home, and it was loaded instead of a new one made. */
  onRecovered(home: Home, choresDropped: boolean): void;
}

const STEPS: readonly Step[] = ["settings", "questions", "review"];

const SUGGEST_FAILURE_KEY = {
  offline: "catalog.questions.offline",
  error: "catalog.questions.error",
  "not-signed-in": "home.notSignedIn",
} as const satisfies Record<string, MessageKey>;

/**
 * For a signed-in User with no Home, in three steps: timezone and Allocation time,
 * the questions the Catalog turns into suggested Chores, and a review where those can be unchecked.
 * Nothing is saved until the last step, which creates the Home and the reviewed Chores together.
 */
export function CreateHome({ onSaved, onRecovered }: Props) {
  // On a Shell tab no page header renders without a Home, so this heading is the screen's one h1.
  const Heading = "h1";
  const { t } = useI18n();
  const zones = useMemo(() => browserTimezones(), []);
  const options = useMemo(() => timezoneOptions(zones), [zones]);
  const initial = useMemo(
    () => ({
      timezone: defaultTimezone(zones, browserTimezone()),
      allocationTime: DEFAULT_ALLOCATION_TIME,
    }),
    [zones],
  );
  const flow = useCreateHomeFlow(initial, { onSaved, onRecovered });
  const { step } = flow;
  const stepRef = useRef<HTMLParagraphElement>(null);
  const arrived = useRef(false);

  // Each step replaces the last, so move the reader to the new one (not on the very first render).
  useEffect(() => {
    if (arrived.current) stepRef.current?.focus();
    arrived.current = true;
  }, [step]);

  const stepLine = (
    <p ref={stepRef} tabIndex={-1} className="my-2 text-text-muted">
      {t("home.create.step", {
        step: STEPS.indexOf(step) + 1,
        total: STEPS.length,
      })}
    </p>
  );

  if (step === "settings") {
    const onSubmit = (event: FormEvent) => {
      event.preventDefault();
      flow.setStep("questions");
    };
    return (
      <section aria-labelledby="create-home-heading" className="mt-8">
        {stepLine}
        <Heading id="create-home-heading">
          {t("home.create.heading")}
        </Heading>
        <form onSubmit={onSubmit} noValidate className="flex flex-col">
          <HomeFields
            values={flow.settings}
            timezones={options}
            fieldErrors={flow.settingsErrors}
            disabled={false}
            onChange={flow.changeSettings}
          />
          {Object.keys(flow.settingsErrors).length > 0 && (
            <p role="alert" className="my-2 text-danger">
              {t("home.invalid.summary")}
            </p>
          )}
          <ButtonRow
            className="mt-8"
            end={<Button type="submit">{t("home.create.next")}</Button>}
          />
        </form>
      </section>
    );
  }

  if (step === "questions") {
    const working = flow.suggest.kind === "working";
    const onSubmit = (event: FormEvent) => {
      event.preventDefault();
      flow.continueFromQuestions();
    };
    return (
      <section aria-labelledby="create-questions-heading" className="mt-8">
        {stepLine}
        <Heading id="create-questions-heading">{t("catalog.questions.heading")}</Heading>
        <form onSubmit={onSubmit} noValidate>
          <Questionnaire
            idPrefix="create-questions"
            value={flow.answers}
            onChange={flow.setAnswers}
            errors={flow.suggest.kind === "invalid" ? flow.suggest.fields : {}}
            disabled={working}
          />

          {flow.suggest.kind === "invalid" && (
            <p role="alert" className="my-2 text-danger">
              {t("catalog.questions.invalid")}
            </p>
          )}
          {flow.suggest.kind === "failed" && (
            <p role="alert" className="my-2 text-danger">
              {t(SUGGEST_FAILURE_KEY[flow.suggest.reason])}
            </p>
          )}

          {flow.suggest.kind === "confirming" ? (
            <div role="group" aria-labelledby="create-regenerate-prompt">
              <p id="create-regenerate-prompt" className="my-2">
                {t("catalog.regenerate.prompt")}
              </p>
              <ButtonRow
                start={
                  <Button variant="secondary" onClick={flow.cancelRegenerate}>
                    {t("catalog.regenerate.cancel")}
                  </Button>
                }
                end={<Button onClick={flow.confirmRegenerate}>{t("catalog.regenerate.confirm")}</Button>}
              />
            </div>
          ) : (
            <ButtonRow
              className="mt-8"
              start={
                <>
                  <Button variant="ghost" className="px-4" disabled={working} onClick={() => flow.setStep("settings")}>
                    {t("home.create.back")}
                  </Button>
                  {flow.canSkip && (
                    <Button
                      variant="ghost"
                      className="px-4 underline underline-offset-[0.2em]"
                      disabled={working}
                      onClick={flow.skip}
                    >
                      {t("catalog.questions.skip")}
                    </Button>
                  )}
                </>
              }
              end={
                <Button type="submit" pending={working}>
                  {t("catalog.questions.submit")}
                </Button>
              }
            />
          )}
        </form>
      </section>
    );
  }

  const saving = flow.create.kind === "saving";
  return (
    <>
      {stepLine}
      <section aria-labelledby="create-review-heading" className="mt-8 flex flex-col gap-4">
        <div>
          <Heading id="create-review-heading">{t("catalog.review.heading")}</Heading>
          <p className="my-2 text-text-muted">{t("catalog.review.lead")}</p>
        </div>
        <ReviewList items={flow.items} errors={flow.itemErrors} tooMany={flow.tooMany} onChange={flow.changeItems} disabled={saving} />
      </section>
      {flow.hasItemErrors && (
        <p role="alert" className="my-2 text-danger">
          {t("home.invalid.summary")}
        </p>
      )}
      {flow.create.kind === "failed" && (
        <p role="alert" className="my-2 text-danger">
          {t(SAVE_FAILURE_KEY[flow.create.reason])}
        </p>
      )}
      <ButtonRow
        className="mt-6"
        start={
          <Button variant="ghost" className="px-4" disabled={saving} onClick={() => flow.setStep("questions")}>
            {t("home.create.back")}
          </Button>
        }
        end={
          <Button pending={saving} onClick={() => void flow.submit()}>
            {t("home.create.submit")}
          </Button>
        }
      />
    </>
  );
}
