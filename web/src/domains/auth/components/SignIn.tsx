import { useMemo, useState, type FormEvent } from "react";
import { Mail } from "lucide-react";
import { Button, EntryLayout, Input } from "@homeowner/bedrock";
import { config } from "../../../shared/config";
import { useI18n } from "../../../shared/i18n";
import { FormError } from "../../../shared/ui/FormError";
import { useStableHandlers } from "../../../shared/ui/useStableHandlers";
import type { CognitoFailure, CognitoResult, SignInResult } from "../api/cognito";
import { useFieldCheck } from "../hooks/useFieldCheck";
import { fieldMessage, formMessage } from "../logic/failureText";
import { createSignInSubmitter } from "../logic/authSubmit";
import { EntryFoot } from "./EntryFoot";
import { EntrySettings } from "./EntrySettings";
import { EntryIllustration } from "./EntryIllustration";
import { EntryTrust } from "./EntryTrust";
import { PasswordField } from "./PasswordField";

interface Props {
  /** Prefilled after confirming an email. */
  initialEmail?: string;
  logIn(email: string, password: string): Promise<SignInResult>;
  /** Asks for a new code for an email that was never confirmed. */
  resend(email: string): Promise<CognitoResult>;
  /** The email was never confirmed and a new code was sent: go to the code screen. */
  onNeedsConfirm(email: string): void;
  onNeedsSignUp(): void;
  /** With the email typed so far, so the next screen starts filled. */
  onForgotPassword(email: string): void;
}

const FORM = "signin";

export function SignIn({
  initialEmail,
  logIn,
  resend,
  onNeedsConfirm,
  onNeedsSignUp,
  onForgotPassword,
}: Props) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  // The failure, not its words, so a language switch re-words it.
  const [problem, setProblem] = useState<CognitoFailure | null>(null);
  const fields = useFieldCheck();

  // The guard lives in the submitter, so a second Enter in the same tick is ignored, not only a disabled button.
  const stable = useStableHandlers({ logIn, resend, onNeedsConfirm });
  const submitter = useMemo(
    () =>
      createSignInSubmitter({
        ...stable,
        onBusy: setBusy,
        onProblem: setProblem,
      }),
    [stable],
  );

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!fields.check(event.currentTarget)) return setProblem(null);
    const form = new FormData(event.currentTarget);
    void submitter(
      String(form.get("email") ?? "").trim(),
      String(form.get("password") ?? ""),
    );
  }

  return (
    <EntryLayout
      hero="tall"
      illustration={<EntryIllustration />}
      title={t("signIn.heading")}
      subtitle={t("signIn.hint")}
      footer={
        <>
          <EntryFoot
            text={t("signIn.newHere")}
            action={t("signIn.newHereAction")}
            onClick={onNeedsSignUp}
          />
          <EntrySettings />
        </>
      }
    >
      <form noValidate onSubmit={submit} className="flex flex-col gap-6">
        <div className="flex flex-col gap-4">
          <Input
            label={t("signIn.emailLabel")}
            name="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            defaultValue={initialEmail}
            required
            icon={Mail}
            error={fields.error("email") ?? fieldMessage(t, problem, "email", config.passwordPolicy)}
          />
          <PasswordField
            label={t("signIn.passwordLabel")}
            labelEnd={
              // A plain button: Bedrock's ghost sm is 48px tall on a phone and would stretch the label row (the design draws a 12px link).
              <button
                type="button"
                onClick={(event) => onForgotPassword(String(new FormData(event.currentTarget.form!).get("email") ?? "").trim())}
                className="caption touch-target cursor-pointer border-0 bg-transparent p-0 text-entry-accent outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              >
                {t("signIn.forgotPassword")}
              </button>
            }
            name="password"
            autoComplete="current-password"
            required
            error={fields.error("password") ?? fieldMessage(t, problem, "password", config.passwordPolicy)}
          />
        </div>
        <div className="flex flex-col">
          <Button type="submit" size="lg" className="w-full" loading={busy}>
            {t("signIn.submit")}
          </Button>
          <FormError form={FORM}>
            {formMessage(t, problem, config.passwordPolicy, [
              "email",
              "password",
            ])}
          </FormError>
        </div>
        <EntryTrust>{t("auth.trust")}</EntryTrust>
      </form>
    </EntryLayout>
  );
}
