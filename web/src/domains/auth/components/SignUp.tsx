import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Mail } from "lucide-react";
import { Button, EntryLayout, Input } from "@homeowner/bedrock";
import { config } from "../../../shared/config";
import { useI18n } from "../../../shared/i18n";
import { FormError } from "../../../shared/ui/FormError";
import { useStableHandlers } from "../../../shared/ui/useStableHandlers";
import type { CognitoFailure, CognitoResult } from "../api/cognito";
import { useFieldCheck } from "../hooks/useFieldCheck";
import { createSignUpSubmitter } from "../logic/authSubmit";
import { fieldMessage, formMessage } from "../logic/failureText";
import { edgeSpaceMessage } from "../logic/newPassword";
import { evaluate } from "../../../../../shared/auth/passwordPolicy";
import { ruleChange, type RuleChange } from "../logic/ruleAnnouncement";
import { announcementText } from "../logic/ruleText";
import { EntryFoot } from "./EntryFoot";
import { EntrySettings } from "./EntrySettings";
import { EntryIllustration } from "./EntryIllustration";
import { EntryTrust } from "./EntryTrust";
import { PasswordField } from "./PasswordField";
import { PasswordRules } from "./PasswordRules";

const ANNOUNCE_DELAY_MS = 600;
const FORM = "signup";

interface Props {
  register(email: string, password: string): Promise<CognitoResult>;
  /** The sign-up went through; the email now needs confirming. */
  onRegistered(email: string): void;
  /** The back link: to sign-in, for someone who already has a login. */
  onHaveLogin(): void;
}

export function SignUp({ register, onRegistered, onHaveLogin }: Props) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  // State holds the failure and the rule change, never their words, so a language switch re-words them.
  const [problem, setProblem] = useState<CognitoFailure | null>(null);
  const fields = useFieldCheck();

  const [password, setPassword] = useState("");
  const [change, setChange] = useState<RuleChange | null>(null);
  const rules = evaluate(config.passwordPolicy, password);
  // A space at an end shows only once a send was tried (mid-typing, another word may follow), then follows the field.
  const [tried, setTried] = useState(false);

  // Announce what changed once typing pauses, against the rules as last announced.
  const announced = useRef(evaluate(config.passwordPolicy, ""));
  useEffect(() => {
    const timer = setTimeout(() => {
      const now = evaluate(config.passwordPolicy, password);
      const next = ruleChange(announced.current, now, password);
      announced.current = now;
      if (next) setChange(next);
    }, ANNOUNCE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [password]);

  // The guard lives in the submitter, so a second Enter in the same tick is ignored, not only a disabled button.
  const stable = useStableHandlers({ register, onRegistered });
  const submitter = useMemo(
    () =>
      createSignUpSubmitter({
        ...stable,
        onBusy: setBusy,
        onProblem: setProblem,
      }),
    [stable],
  );

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTried(true);
    if (!fields.check(event.currentTarget)) return setProblem(null);
    const form = new FormData(event.currentTarget);
    const newPassword = String(form.get("password") ?? "");
    if (edgeSpaceMessage(t, newPassword) !== null) {
      setProblem(null);
      return (event.currentTarget.elements.namedItem("password") as HTMLInputElement).focus();
    }
    void submitter(String(form.get("email") ?? "").trim(), newPassword);
  }

  return (
    <EntryLayout
      hero="short"
      illustration={
        <EntryIllustration
          back={{ label: t("auth.back"), onClick: onHaveLogin }}
        />
      }
      title={t("signUp.heading")}
      subtitle={t("signUp.hint")}
      footer={
        <>
          <EntryFoot
            text={t("signUp.haveLogin")}
            action={t("signIn.submit")}
            onClick={onHaveLogin}
          />
          <EntrySettings />
        </>
      }
    >
      <form
        noValidate
        onSubmit={submit}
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
        <div className="flex flex-col gap-4">
          <Input
            label={t("signUp.emailLabel")}
            name="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            required
            icon={Mail}
            error={fields.error("email") ?? fieldMessage(t, problem, "email", config.passwordPolicy)}
          />
          <PasswordField
            label={t("signUp.passwordLabel")}
            name="password"
            autoComplete="new-password"
            required
            aria-describedby="signup-password-rules"
            error={
              fields.error("password") ??
              (tried ? edgeSpaceMessage(t, password) : null) ??
              fieldMessage(t, problem, "password", config.passwordPolicy)
            }
          />
          <PasswordRules id="signup-password-rules" rules={rules} />
        </div>
        <div className="flex flex-col">
          <div role="status" aria-atomic="true" className="sr-only">
            {announcementText(t, change)}
          </div>
          <Button type="submit" size="lg" className="w-full" loading={busy}>
            {t("signUp.submit")}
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
