import { Banner, Button, Input } from "@homeowner/bedrock";
import { Eye, EyeOff, Lock, Mail } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useI18n } from "../shared/i18n/I18nProvider";
import { useAuth } from "./AuthContext";
import { EntryLink, EntryPage } from "./EntryPage";
import { EntrySettings } from "./EntrySettings";
import type { CognitoFailure } from "./cognito";

export function SignIn({
  initialEmail = "",
  onForgot,
  onSignUp,
  onNeedsConfirm,
}: {
  initialEmail?: string;
  onForgot: () => void;
  onSignUp: () => void;
  /** The login exists but its email was never confirmed (a reload mid sign-up): finish it on the confirm screen. */
  onNeedsConfirm: (email: string) => void;
}) {
  const { t } = useI18n();
  const { signIn } = useAuth();
  const [pending, setPending] = useState(false);
  const [shown, setShown] = useState(false);
  const [failure, setFailure] = useState<CognitoFailure | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    setPending(true);
    setFailure(null);
    const result = await signIn(email, String(form.get("password") ?? ""));
    setPending(false);
    // On success the session store changes and this screen is replaced.
    if (result?.kind === "not-confirmed") onNeedsConfirm(email);
    else setFailure(result);
  }

  // Only the failures sign-in can end in have words; anything else is the generic one.
  const message = failure && (["not-authorized", "rate-limited", "network"].includes(failure.kind) ? failure.kind : "error");
  const Eyes = shown ? EyeOff : Eye;

  return (
    <EntryPage
      title={t("signIn.title")}
      subtitle={t("signIn.intro")}
      stepKey="sign-in"
      hero="tall"
      footer={
        <>
          <p className="body m-0">
            {t("signIn.newHere")}{" "}
            <EntryLink onClick={onSignUp}>{t("signIn.createAccount")}</EntryLink>
          </p>
          <EntrySettings />
        </>
      }
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-6">
        {message && <Banner tone="danger">{t(`signIn.error.${message}` as "signIn.error.error")}</Banner>}
        <div className="flex flex-col gap-4">
          <Input label={t("signIn.email")} name="email" type="email" autoComplete="username" defaultValue={initialEmail} required icon={Mail} />
          <Input
            label={t("signIn.password")}
            name="password"
            type={shown ? "text" : "password"}
            autoComplete="current-password"
            required
            icon={Lock}
            end={
              <button
                type="button"
                onClick={() => setShown(!shown)}
                aria-label={t(shown ? "auth.hidePassword" : "auth.showPassword")}
                aria-pressed={shown}
                className="grid size-11 shrink-0 place-items-center rounded-md text-text-muted focus-visible:outline-2 focus-visible:outline-focus"
              >
                <Eyes aria-hidden className="size-5" />
              </button>
            }
            labelEnd={
              <EntryLink small onClick={onForgot}>
                {t("signIn.forgot")}
              </EntryLink>
            }
          />
        </div>
        <Button type="submit" size="lg" loading={pending}>
          {pending ? t("signIn.submitting") : t("signIn.submit")}
        </Button>
        <p className="caption m-0 flex items-center justify-center gap-1 text-text-muted">
          <Lock aria-hidden className="size-3" />
          {t("auth.trust")}
        </p>
      </form>
    </EntryPage>
  );
}
