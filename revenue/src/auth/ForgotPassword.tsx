import { Banner, Button, Input } from "@homeowner/bedrock";
import { KeyRound, Mail } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useI18n } from "../shared/i18n/I18nProvider";
import { CodeField } from "./CodeField";
import { EntryLink, EntryPage } from "./EntryPage";
import { PasswordFields } from "./PasswordFields";
import { meetsPolicy } from "./PasswordRules";
import { codeDigits } from "./code";
import { confirmForgotPassword, forgotPassword, type CognitoResult } from "./cognito";
import { hasEdgeSpace } from "../../../shared/auth/passwordPolicy";

type Step = { name: "email" } | { name: "code"; email: string } | { name: "done" };

const ERROR_KINDS = ["wrong-code", "expired-code", "invalid-password", "rate-limited", "network"];

export function ForgotPassword({ onBack }: { onBack: () => void }) {
  const { t } = useI18n();
  const [step, setStep] = useState<Step>({ name: "email" });
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [tried, setTried] = useState(false);

  async function run(action: () => Promise<CognitoResult>, onOk: () => void) {
    setPending(true);
    setFailure(null);
    const result = await action();
    setPending(false);
    if (result.kind === "ok") onOk();
    else setFailure(result.kind);
  }

  function sendCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get("email") ?? "").trim();
    void run(() => forgotPassword(email), () => setStep({ name: "code", email }));
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTried(true);
    if (hasEdgeSpace(password)) {
      setFailure(null);
      return (event.currentTarget.elements.namedItem("password") as HTMLInputElement).focus();
    }
    if (step.name !== "code" || password !== confirm) return;
    if (!meetsPolicy(password)) return setFailure("invalid-password");
    const code = codeDigits(String(new FormData(event.currentTarget).get("code") ?? ""));
    void run(() => confirmForgotPassword(step.email, code, password), () => setStep({ name: "done" }));
  }

  const error = failure && <Banner tone="danger">{t(`forgot.error.${ERROR_KINDS.includes(failure) ? failure : "error"}` as "forgot.error.error")}</Banner>;

  if (step.name === "done") {
    return (
      <EntryPage title={t("forgot.doneTitle")} subtitle={t("forgot.done")} stepKey="done">
        <Button size="lg" onClick={onBack}>
          {t("forgot.back")}
        </Button>
      </EntryPage>
    );
  }

  if (step.name === "code") {
    return (
      <EntryPage
        title={t("forgot.codeTitle")}
        subtitle={t("forgot.codeIntro", { email: step.email })}
        stepKey="code"
        overline={t("forgot.step", { n: 2 })}
        hero="short"
        pin={KeyRound}
        onBack={() => {
          setFailure(null);
          setTried(false);
          setStep({ name: "email" });
        }}
      >
        <form onSubmit={save} className="flex flex-col gap-6">
          {error}
          <div className="flex flex-col gap-4">
            <CodeField label={t("auth.code")} name="code" required />
            <PasswordFields label={t("forgot.newPassword")} password={password} onPassword={setPassword} confirm={confirm} onConfirm={setConfirm} tried={tried} />
          </div>
          <Button type="submit" size="lg" loading={pending}>
            {pending ? t("forgot.saving") : t("forgot.save")}
          </Button>
        </form>
      </EntryPage>
    );
  }

  return (
    <EntryPage
      title={t("forgot.title")}
      subtitle={t("forgot.intro")}
      stepKey="email"
      overline={t("forgot.step", { n: 1 })}
      footer={
        <p className="body m-0">
          {t("forgot.remembered")}{" "}
          <EntryLink onClick={onBack}>{t("forgot.backLink")}</EntryLink>
        </p>
      }
    >
      <form onSubmit={sendCode} className="flex flex-col gap-6">
        {error}
        <Input label={t("forgot.email")} name="email" type="email" autoComplete="username" required icon={Mail} />
        <Button type="submit" size="lg" loading={pending}>
          {pending ? t("forgot.sending") : t("forgot.send")}
        </Button>
      </form>
    </EntryPage>
  );
}
