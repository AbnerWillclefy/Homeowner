import { Banner, Button, Input } from "@homeowner/bedrock";
import { Lock, Mail } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useI18n } from "../shared/i18n/I18nProvider";
import { EntryLink, EntryPage } from "./EntryPage";
import { EntrySettings } from "./EntrySettings";
import { PasswordFields } from "./PasswordFields";
import { meetsPolicy } from "./PasswordRules";
import { signUp } from "./cognito";
import { hasEdgeSpace } from "../../../shared/auth/passwordPolicy";

const ERROR_KINDS = ["already-registered", "invalid-password", "invalid-input", "rate-limited", "network"];

/** Email, a password checked against the pool's rules, and its confirmation. On success the emailed code is next. */
export function SignUp({ onConfirm, onSignIn }: { onConfirm: (email: string) => void; onSignIn: () => void }) {
  const { t } = useI18n();
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [tried, setTried] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTried(true);
    if (hasEdgeSpace(password)) {
      setFailure(null);
      return (event.currentTarget.elements.namedItem("password") as HTMLInputElement).focus();
    }
    if (pending || password !== confirm) return;
    // The checklist is guidance, Cognito stays the authority; this saves the round trip.
    if (!meetsPolicy(password)) return setFailure("invalid-password");
    const email = String(new FormData(event.currentTarget).get("email") ?? "").trim();
    setPending(true);
    setFailure(null);
    const result = await signUp(email, password);
    setPending(false);
    if (result.kind === "ok") onConfirm(email);
    else setFailure(result.kind);
  }

  return (
    <EntryPage
      title={t("signUp.title")}
      subtitle={t("signUp.intro")}
      stepKey="sign-up"
      hero="short"
      footer={
        <>
          <p className="body m-0">
            {t("signUp.haveAccount")}{" "}
            <EntryLink onClick={onSignIn}>{t("signUp.signIn")}</EntryLink>
          </p>
          <EntrySettings />
        </>
      }
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-6">
        {failure && <Banner tone="danger">{t(`signUp.error.${ERROR_KINDS.includes(failure) ? failure : "error"}` as "signUp.error.error")}</Banner>}
        <div className="flex flex-col gap-4">
          <Input label={t("signUp.email")} name="email" type="email" autoComplete="username" required icon={Mail} />
          <PasswordFields label={t("signUp.password")} password={password} onPassword={setPassword} confirm={confirm} onConfirm={setConfirm} tried={tried} />
        </div>
        <Button type="submit" size="lg" loading={pending}>
          {pending ? t("signUp.submitting") : t("signUp.submit")}
        </Button>
        <p className="caption m-0 flex items-center justify-center gap-1 text-text-muted">
          <Lock aria-hidden className="size-3" />
          {t("auth.trust")}
        </p>
      </form>
    </EntryPage>
  );
}
