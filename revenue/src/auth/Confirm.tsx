import { Banner, Button } from "@homeowner/bedrock";
import { Mail } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useI18n } from "../shared/i18n/I18nProvider";
import { CodeField } from "./CodeField";
import { EntryPage } from "./EntryPage";
import { codeDigits } from "./code";
import { confirmSignUp, resendCode, type CognitoResult } from "./cognito";

const ERROR_KINDS = ["wrong-code", "expired-code", "rate-limited", "network"];

/** The emailed code for `email`. Resending is always on offer, since the first email can land in spam or arrive late. */
export function Confirm({ email, onConfirmed, onBack }: { email: string; onConfirmed: () => void; onBack: () => void }) {
  const { t } = useI18n();
  // Which button runs, so only that one spins and keeps the focus; the other is disabled while either runs.
  const [running, setRunning] = useState<"confirm" | "resend" | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [resent, setResent] = useState(false);

  async function run(name: "confirm" | "resend", action: () => Promise<CognitoResult>, onOk: () => void) {
    // One request at a time: a double tap or a resend during a confirm sends nothing.
    if (running) return;
    setRunning(name);
    setFailure(null);
    setResent(false);
    const result = await action();
    setRunning(null);
    if (result.kind === "ok") onOk();
    else setFailure(result.kind);
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = codeDigits(String(new FormData(event.currentTarget).get("code") ?? ""));
    void run("confirm", () => confirmSignUp(email, code), onConfirmed);
  }

  return (
    <EntryPage title={t("confirm.title")} subtitle={t("confirm.intro", { email })} stepKey="confirm" pin={Mail} onBack={onBack}>
      <form onSubmit={onSubmit} className="flex flex-col gap-6">
        {failure && <Banner tone="danger">{t(`confirm.error.${ERROR_KINDS.includes(failure) ? failure : "error"}` as "confirm.error.error")}</Banner>}
        {resent && <Banner tone="positive">{t("confirm.resent")}</Banner>}
        <CodeField label={t("auth.code")} name="code" required />
        <div className="flex flex-col gap-2">
          <Button type="submit" size="lg" disabled={running !== null} loading={running === "confirm"}>
            {running === "confirm" ? t("confirm.submitting") : t("confirm.submit")}
          </Button>
          <Button variant="ghost" size="lg" disabled={running !== null} loading={running === "resend"} onClick={() => void run("resend", () => resendCode(email), () => setResent(true))}>
            {t("auth.resend")}
          </Button>
        </div>
      </form>
    </EntryPage>
  );
}
