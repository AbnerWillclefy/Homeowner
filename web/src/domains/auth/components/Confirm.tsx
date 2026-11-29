import { useMemo, useState, type FormEvent } from "react";
import { Mail } from "lucide-react";
import { Button, PageHeader } from "@homeowner/bedrock";
import { config } from "../../../shared/config";
import { useI18n } from "../../../shared/i18n";
import { createConfirmSubmitter, type ConfirmAction } from "../logic/authSubmit";
import type { CognitoFailure, CognitoResult } from "../api/cognito";
import { EMAIL_MARKER, splitAtEmail } from "../logic/emailMarker";
import { fieldMessage, formMessage } from "../logic/failureText";
import { FormError } from "../../../shared/ui/FormError";
import { useStableHandlers } from "../../../shared/ui/useStableHandlers";
import { useToast } from "../../../shared/ui/useToast";
import { BackRow } from "./BackRow";
import { CodeField } from "./CodeField";

const FORM = "confirm";
const noop = () => {};

interface Props {
  email: string;
  confirm(email: string, code: string): Promise<CognitoResult>;
  resend(email: string): Promise<CognitoResult>;
  onConfirmed(email: string): void;
  /** The back link, "Criar conta": the way to a different e-mail. */
  onBack(): void;
}

export function Confirm({ email, confirm, resend, onConfirmed, onBack }: Props) {
  const { t } = useI18n();
  // Which button runs, so only that one spins; the other is just disabled while any runs.
  const [running, setRunning] = useState<ConfirmAction | null>(null);
  const busy = running !== null;
  // State holds the failure and a flag, never their words, so a language switch re-words them.
  const [problem, setProblem] = useState<CognitoFailure | null>(null);
  const toast = useToast();
  const [before, after] = splitAtEmail(t("confirm.intro", { email: EMAIL_MARKER }));

  // One guard for confirming and resending: either one in flight holds the other, and a repeat is ignored.
  const stable = useStableHandlers({ confirm, resend, onConfirmed });
  const form = useMemo(
    () =>
      createConfirmSubmitter({
        ...stable,
        onBusy: noop, // `running` already says whether anything is in flight
        onRunning: setRunning,
        onProblem: setProblem,
        // A new code was sent and nothing is left to decide: a toast, not a message the form has to clear.
        onResent: () => toast.show({ messageKey: "confirm.resent", tone: "success" }),
      }),
    [stable, toast],
  );

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void form.submit(email, String(new FormData(event.currentTarget).get("code") ?? "").trim());
  }

  function sendAgain() {
    void form.resend(email);
  }

  return (
    <>
      <BackRow label={t("signUp.heading")} onClick={onBack} />
      <form onSubmit={submit} aria-labelledby="confirm-heading" className="flex flex-1 flex-col gap-6">
        <span aria-hidden="true" className="grid size-14 place-items-center rounded-md bg-brand-soft text-brand">
          <Mail size={24} />
        </span>
        <PageHeader
          id="confirm-heading"
          title={t("confirm.heading")}
          wrapSubtitle
          subtitle={
            <>
              {before}
              <strong className="text-text [overflow-wrap:anywhere]">{email}</strong>
              {after}
            </>
          }
        />
        <CodeField label={t("confirm.codeLabel")} name="code" required error={fieldMessage(t, problem, "code", config.passwordPolicy)} />
        <FormError form={FORM}>{formMessage(t, problem, config.passwordPolicy)}</FormError>
        <div className="mt-auto flex flex-col gap-2">
          <Button type="submit" size="lg" className="w-full" disabled={busy} loading={running === "submit"}>
            {t("confirm.submit")}
          </Button>
          <Button variant="ghost" size="lg" className="w-full" onClick={sendAgain} disabled={busy} loading={running === "resend"}>
            {t("confirm.resend")}
          </Button>
        </div>
      </form>
    </>
  );
}
