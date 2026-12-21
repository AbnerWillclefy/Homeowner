import { useMemo, useState, type FormEvent } from "react";
import { CircleCheck, Mail } from "lucide-react";
import { Button, EntryLayout } from "@homeowner/bedrock";
import { config } from "../../../shared/config";
import { useI18n } from "../../../shared/i18n";
import {
  createConfirmSubmitter,
  type ConfirmAction,
} from "../logic/authSubmit";
import type { CognitoFailure, CognitoResult } from "../api/cognito";
import { useFieldCheck } from "../hooks/useFieldCheck";
import { EMAIL_MARKER, splitAtEmail } from "../logic/emailMarker";
import { fieldMessage, formMessage } from "../logic/failureText";
import { FormError } from "../../../shared/ui/FormError";
import { useStableHandlers } from "../../../shared/ui/useStableHandlers";
import { useToast } from "../../../shared/ui/useToast";
import { CodeField } from "./CodeField";
import { EntryIllustration } from "./EntryIllustration";

const FORM = "confirm";
const noop = () => {};

interface Props {
  email: string;
  confirm(email: string, code: string): Promise<CognitoResult>;
  resend(email: string): Promise<CognitoResult>;
  /** The "Começar" button of the account-created step: on to sign-in with this e-mail filled in. */
  onConfirmed(email: string): void;
  /** The back button on the hero: the way back to the screen that opened this one (sign-up, or sign-in with the same e-mail). */
  onBack(): void;
}

export function Confirm({
  email,
  confirm,
  resend,
  onConfirmed,
  onBack,
}: Props) {
  const { t } = useI18n();
  // Which button runs, so only that one spins; the other is just disabled while any runs.
  const [running, setRunning] = useState<ConfirmAction | null>(null);
  const busy = running !== null;
  // State holds the failure and a flag, never their words, so a language switch re-words them.
  const [problem, setProblem] = useState<CognitoFailure | null>(null);
  const fields = useFieldCheck();
  const toast = useToast();
  // The code was accepted: the step turns into "Conta criada!", and its button does what confirming used to.
  const [done, setDone] = useState(false);
  const [before, after] = splitAtEmail(
    t("confirm.intro", { email: EMAIL_MARKER }),
  );

  // One guard for confirming and resending: either one in flight holds the other, and a repeat is ignored.
  const stable = useStableHandlers({
    confirm,
    resend,
    onConfirmed: () => setDone(true),
  });
  const form = useMemo(
    () =>
      createConfirmSubmitter({
        ...stable,
        onBusy: noop, // `running` already says whether anything is in flight
        onRunning: setRunning,
        onProblem: setProblem,
        // A new code was sent and nothing is left to decide: a toast, not a message the form has to clear.
        onResent: () =>
          toast.show({ messageKey: "confirm.resent", tone: "success" }),
      }),
    [stable, toast],
  );

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!fields.check(event.currentTarget)) return setProblem(null);
    void form.submit(
      email,
      String(new FormData(event.currentTarget).get("code") ?? "").trim(),
    );
  }

  function sendAgain() {
    void form.resend(email);
  }

  if (done) {
    return (
      <EntryLayout
        stepKey="done"
        celebrate
        illustration={<EntryIllustration />}
        title={t("confirm.done.heading")}
        subtitle={t("confirm.done.hint")}
      >
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {(
            [
              "confirm.done.confirmed",
              "confirm.done.password",
              "confirm.done.next",
            ] as const
          ).map((key) => (
            <li key={key} className="body flex items-center gap-2">
              <CircleCheck
                aria-hidden="true"
                size={16}
                className="shrink-0 text-positive"
              />
              {t(key)}
            </li>
          ))}
        </ul>
        <Button size="lg" className="w-full" onClick={() => onConfirmed(email)}>
          {t("confirm.done.cta")}
        </Button>
      </EntryLayout>
    );
  }

  return (
    <EntryLayout
      stepKey="code"
      illustration={
        <EntryIllustration
          badge={Mail}
          back={{ label: t("auth.back"), onClick: onBack }}
        />
      }
      title={t("confirm.heading")}
      subtitle={
        <>
          {before}
          <span className="[overflow-wrap:anywhere]">{email}</span>
          {after}
        </>
      }
    >
      <form noValidate onSubmit={submit} className="flex flex-col gap-6">
        <CodeField
          label={t("confirm.codeLabel")}
          name="code"
          required
          error={fields.error("code") ?? fieldMessage(t, problem, "code", config.passwordPolicy)}
        />
        <div className="flex flex-col gap-2">
          <div className="flex flex-col">
            <Button
              type="submit"
              size="lg"
              className="w-full"
              disabled={busy}
              loading={running === "submit"}
            >
              {t("confirm.submit")}
            </Button>
            <FormError form={FORM}>
              {formMessage(t, problem, config.passwordPolicy, ["code"])}
            </FormError>
          </div>
          <Button
            variant="ghost"
            size="lg"
            className="w-full"
            onClick={sendAgain}
            disabled={busy}
            loading={running === "resend"}
          >
            {t("confirm.resend")}
          </Button>
        </div>
      </form>
    </EntryLayout>
  );
}
