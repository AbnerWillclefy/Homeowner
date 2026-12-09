import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Key, Mail } from "lucide-react";
import { Button, EntryLayout, Input, StepIndicator } from "@homeowner/bedrock";
import { config } from "../../../shared/config";
import { useI18n } from "../../../shared/i18n";
import { FormError } from "../../../shared/ui/FormError";
import { useStableHandlers } from "../../../shared/ui/useStableHandlers";
import type { CognitoFailure, CognitoResult } from "../api/cognito";
import { EMAIL_MARKER, splitAtEmail } from "../logic/emailMarker";
import { fieldMessage, formMessage } from "../logic/failureText";
import { createStepSubmitter } from "../logic/authSubmit";
import { weakPasswordMessage } from "../logic/newPassword";
import { evaluate } from "../../../../../shared/auth/passwordPolicy";
import { EntryFoot } from "./EntryFoot";
import { EntryIllustration } from "./EntryIllustration";
import { CodeField } from "./CodeField";
import { PasswordField } from "./PasswordField";
import { PasswordRules } from "./PasswordRules";
import { ruleChange, type RuleChange } from "../logic/ruleAnnouncement";
import { announcementText } from "../logic/ruleText";

const FORM = "forgot";
const STEPS = 2;
const ANNOUNCE_DELAY_MS = 600;

type Step = { step: "email" } | { step: "code"; email: string };

interface Props {
  request(email: string): Promise<CognitoResult>;
  reset(email: string, code: string, password: string): Promise<CognitoResult>;
  /** The password was changed; go to sign-in with this email filled in. */
  onReset(email: string): void;
  /** The back link, "Entrar". */
  onBack(): void;
}

/**
 * Two steps in local state: ask for a code by email, then trade the code for a new password. A new password that
 * breaks the policy is answered on the field, from the policy itself, and no request is sent.
 */
export function ForgotPassword({ request, reset, onReset, onBack }: Props) {
  const { t } = useI18n();
  const [at, setAt] = useState<Step>({ step: "email" });
  const [busy, setBusy] = useState(false);
  // The failure, not its words, so a language switch re-words it.
  const [problem, setProblem] = useState<CognitoFailure | null>(null);
  // Once a save was tried with a weak password the rule error shows, and follows the field as it is edited.
  const [tried, setTried] = useState(false);
  const [password, setPassword] = useState("");

  // Announce what changed once typing pauses, as sign-up does.
  const [ruleNote, setRuleNote] = useState<RuleChange | null>(null);
  const announced = useRef(evaluate(config.passwordPolicy, ""));
  useEffect(() => {
    const timer = setTimeout(() => {
      const now = evaluate(config.passwordPolicy, password);
      const next = ruleChange(announced.current, now, password);
      announced.current = now;
      if (next) setRuleNote(next);
    }, ANNOUNCE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [password]);

  const stable = useStableHandlers({ request, reset, onReset });
  const ask = useMemo(
    () =>
      createStepSubmitter({
        task: stable.request,
        onOk: (email: string) => setAt({ step: "code", email }),
        onBusy: setBusy,
        onProblem: setProblem,
      }),
    [stable],
  );
  const change = useMemo(
    () =>
      createStepSubmitter({
        task: stable.reset,
        onOk: (email: string) => stable.onReset(email),
        onBusy: setBusy,
        onProblem: setProblem,
      }),
    [stable],
  );

  function submitEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void ask(
      String(new FormData(event.currentTarget).get("email") ?? "").trim(),
    );
  }

  function submitCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (at.step !== "code") return;
    const form = new FormData(event.currentTarget);
    const newPassword = String(form.get("password") ?? "");
    setTried(true);
    // Cognito would refuse it anyway: say why on the field now, and send nothing.
    if (weakPasswordMessage(t, config.passwordPolicy, newPassword) !== null)
      return;
    void change(at.email, String(form.get("code") ?? "").trim(), newPassword);
  }

  function startAgain() {
    setProblem(null);
    setPassword("");
    setTried(false);
    setAt({ step: "email" });
  }

  const illustration = (
    <EntryIllustration
      badge={Key}
      back={{ label: t("auth.back"), onClick: onBack }}
    />
  );
  const progress = (step: number, name: string) => (
    <StepIndicator
      label={t("forgot.progress", { step, total: STEPS })}
      current={step}
      total={STEPS}
      name={name}
    />
  );

  // The keys stop React reusing the email input as the code input, which would carry the typed email into it.
  if (at.step === "email") {
    return (
      <EntryLayout
        stepKey="email"
        illustration={illustration}
        title={t("forgot.heading")}
        subtitle={t("forgot.intro")}
        footer={
          <EntryFoot
            text={t("forgot.remembered")}
            action={t("signIn.submit")}
            onClick={onBack}
          />
        }
      >
        <form
          key="email"
          onSubmit={submitEmail}
          className="flex flex-col gap-6"
        >
          {progress(1, t("forgot.step.email"))}
          <Input
            label={t("signIn.emailLabel")}
            name="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            required
            icon={Mail}
            error={fieldMessage(t, problem, "email", config.passwordPolicy)}
          />
          <div className="flex flex-col">
            <Button type="submit" size="lg" className="w-full" loading={busy}>
              {t("forgot.send")}
            </Button>
            <FormError form={FORM}>
              {formMessage(t, problem, config.passwordPolicy, ["email"])}
            </FormError>
          </div>
        </form>
      </EntryLayout>
    );
  }

  const [before, after] = splitAtEmail(
    t("forgot.sent", { email: EMAIL_MARKER }),
  );
  // No resend button here, so an expired code points at "Start again" instead.
  const expired = problem?.kind === "expired-code";
  const codeError = expired
    ? t("forgot.failure.expiredCode")
    : fieldMessage(t, problem, "code", config.passwordPolicy);
  const passwordError =
    (tried ? weakPasswordMessage(t, config.passwordPolicy, password) : null) ??
    fieldMessage(t, problem, "password", config.passwordPolicy);
  return (
    <EntryLayout
      stepKey="code"
      illustration={illustration}
      title={t("forgot.codeHeading")}
      subtitle={
        <>
          {before}
          <span className="[overflow-wrap:anywhere]">{at.email}</span>
          {after}
        </>
      }
    >
      <form
        key="code"
        onSubmit={submitCode}
        onChange={(event) =>
          setPassword(
            String(
              (
                event.currentTarget.elements.namedItem(
                  "password",
                ) as HTMLInputElement
              ).value,
            ),
          )
        }
        className="flex flex-col gap-6"
      >
        {progress(2, t("forgot.step.code"))}
        <div className="flex flex-col gap-4">
          <CodeField
            label={t("confirm.codeLabel")}
            name="code"
            required
            error={codeError}
          />
          <PasswordField
            label={t("forgot.newPasswordLabel")}
            name="password"
            autoComplete="new-password"
            required
            aria-describedby="forgot-password-rules"
            error={passwordError}
          />
          <PasswordRules
            id="forgot-password-rules"
            rules={evaluate(config.passwordPolicy, password)}
          />
        </div>
        <div className="flex flex-col gap-2">
          <div className="flex flex-col">
            <div role="status" aria-atomic="true" className="sr-only">
              {announcementText(t, ruleNote)}
            </div>
            <Button type="submit" size="lg" className="w-full" loading={busy}>
              {t("forgot.submit")}
            </Button>
            <FormError form={FORM}>
              {formMessage(t, problem, config.passwordPolicy, [
                "code",
                "password",
              ])}
            </FormError>
          </div>
          {expired && (
            <Button
              variant="ghost"
              size="lg"
              className="w-full"
              onClick={startAgain}
              disabled={busy}
            >
              {t("forgot.startAgain")}
            </Button>
          )}
        </div>
      </form>
    </EntryLayout>
  );
}
