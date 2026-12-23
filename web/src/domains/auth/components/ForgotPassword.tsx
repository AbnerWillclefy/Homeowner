import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Key, Mail, WifiOff } from "lucide-react";
import { Banner, Button, EntryLayout, Input } from "@homeowner/bedrock";
import { config } from "../../../shared/config";
import { useI18n } from "../../../shared/i18n";
import { FormError } from "../../../shared/ui/FormError";
import { useStableHandlers } from "../../../shared/ui/useStableHandlers";
import { useToast } from "../../../shared/ui/useToast";
import type { CognitoFailure, CognitoResult } from "../api/cognito";
import { useFieldCheck } from "../hooks/useFieldCheck";
import { EMAIL_MARKER, splitAtEmail } from "../logic/emailMarker";
import { fieldMessage, formMessage } from "../logic/failureText";
import { createConfirmSubmitter, createStepSubmitter, type ConfirmAction } from "../logic/authSubmit";
import { newPasswordMessage } from "../logic/newPassword";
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
const noop = () => {};

/** Step 1 keeps the address of the code step it came back from, so the field is filled again. */
type Step = { step: "email"; email?: string } | { step: "code"; email: string };

interface Props {
  /** Filled into step 1: the address typed on sign-in. */
  initialEmail?: string;
  request(email: string): Promise<CognitoResult>;
  reset(email: string, code: string, password: string): Promise<CognitoResult>;
  /** The password was changed; go to sign-in with this email filled in. */
  onReset(email: string): void;
  /** Leaving the screen, from step 1's back arrow or the "Entrar" link, with the email typed so far. */
  onBack(email: string): void;
}

/**
 * Two steps in local state: ask for a code by email, then trade the code for a new password. A new password that
 * breaks the policy, or has a space at an end, is answered on the field and no request is sent.
 */
export function ForgotPassword({ initialEmail, request, reset, onReset, onBack }: Props) {
  const { t } = useI18n();
  const [at, setAt] = useState<Step>({ step: "email" });
  const [busy, setBusy] = useState(false);
  // Which button of step 2 runs, so only that one spins; the other is just disabled while any runs.
  const [running, setRunning] = useState<ConfirmAction | null>(null);
  const toast = useToast();
  const emailForm = useRef<HTMLFormElement>(null);
  // The failure, not its words, so a language switch re-words it.
  const [problem, setProblem] = useState<CognitoFailure | null>(null);
  const fields = useFieldCheck();
  // Which button of step 2 was pressed last, so a rate limit is worded for what it limited.
  const [lastAction, setLastAction] = useState<ConfirmAction>("submit");
  // Once a save was tried the new password's error shows, and follows the field as it is edited.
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
  // One guard for saving and for sending another code: either one in flight holds the other.
  const code = useMemo(
    () =>
      createConfirmSubmitter<[code: string, password: string]>({
        confirm: stable.reset,
        resend: stable.request,
        onConfirmed: stable.onReset,
        onBusy: noop, // `running` already says whether anything is in flight
        onRunning: setRunning,
        onProblem: setProblem,
        onResent: () => toast.show({ messageKey: "confirm.resent", tone: "success" }),
      }),
    [stable, toast],
  );

  function submitEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!fields.check(event.currentTarget)) return setProblem(null);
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
    if (!fields.check(event.currentTarget)) return setProblem(null);
    // Cognito would refuse it anyway: say why on the field now, and send nothing.
    if (newPasswordMessage(t, config.passwordPolicy, newPassword) !== null) {
      setProblem(null);
      return (event.currentTarget.elements.namedItem("password") as HTMLInputElement).focus();
    }
    setLastAction("submit");
    void code.submit(at.email, String(form.get("code") ?? "").trim(), newPassword);
  }

  /** Step 2's back arrow: step 1 again, with the email kept. */
  function backToEmail(email: string) {
    setProblem(null);
    setPassword("");
    setTried(false);
    setAt({ step: "email", email });
  }

  function leave() {
    onBack(String(new FormData(emailForm.current!).get("email") ?? "").trim());
  }

  const illustration = (
    <EntryIllustration
      badge={Key}
      // Back during a request would let its late result land on step 1.
      back={{
        label: t("auth.back"),
        onClick: at.step === "code" ? () => backToEmail(at.email) : leave,
        disabled: running !== null,
      }}
    />
  );

  // The keys stop React reusing the email input as the code input, which would carry the typed email into it.
  if (at.step === "email") {
    return (
      <EntryLayout
        stepKey="email"
        overline={t("forgot.progress", { step: 1, total: STEPS })}
        illustration={illustration}
        title={t("forgot.heading")}
        subtitle={t("forgot.intro")}
        footer={
          <EntryFoot
            text={t("forgot.remembered")}
            action={t("signIn.submit")}
            onClick={leave}
          />
        }
      >
        <form
          key="email"
          ref={emailForm}
          noValidate
          onSubmit={submitEmail}
          className="flex flex-col gap-6"
        >
          <Input
            label={t("signIn.emailLabel")}
            name="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            defaultValue={at.email ?? initialEmail}
            required
            icon={Mail}
            error={fields.error("email") ?? fieldMessage(t, problem, "email", config.passwordPolicy)}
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
  const codeError = fields.error("code") ?? fieldMessage(t, problem, "code", config.passwordPolicy);
  // Rate limit and a lost connection are about the request, not a field: a banner above the buttons, as drawn.
  const banner = problem?.kind === "rate-limited" || problem?.kind === "network" ? problem.kind : null;
  const passwordError =
    (tried ? newPasswordMessage(t, config.passwordPolicy, password) : null) ??
    fieldMessage(t, problem, "password", config.passwordPolicy);
  return (
    <EntryLayout
      stepKey="code"
      overline={t("forgot.progress", { step: 2, total: STEPS })}
      hero="short"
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
        noValidate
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
        {banner === "rate-limited" && (
          <Banner tone="danger">
            {t(lastAction === "resend" ? "forgot.banner.rateLimited" : "auth.failure.rateLimited")}
          </Banner>
        )}
        {banner === "network" && (
          <Banner tone="warning" icon={WifiOff}>
            {t("forgot.banner.offline")}
          </Banner>
        )}
        <div className="flex flex-col gap-2">
          <div className="flex flex-col">
            <div role="status" aria-atomic="true" className="sr-only">
              {announcementText(t, ruleNote)}
            </div>
            <Button
              type="submit"
              size="lg"
              className="w-full"
              disabled={running !== null}
              loading={running === "submit"}
            >
              {running === "submit" ? t("forgot.saving") : t("forgot.submit")}
            </Button>
            <FormError form={FORM}>
              {banner === null &&
                formMessage(t, problem, config.passwordPolicy, [
                  "code",
                  "password",
                ])}
            </FormError>
          </div>
          <Button
            variant="ghost"
            size="lg"
            className="w-full"
            onClick={() => {
              setLastAction("resend");
              void code.resend(at.email);
            }}
            disabled={running !== null}
            loading={running === "resend"}
          >
            {t("confirm.resend")}
          </Button>
        </div>
      </form>
    </EntryLayout>
  );
}
