import { Input } from "@homeowner/bedrock";
import { CircleCheck, Eye, EyeOff, Lock } from "lucide-react";
import { useId, useState } from "react";
import { useI18n } from "../shared/i18n/I18nProvider";
import { hasEdgeSpace } from "../../../shared/auth/passwordPolicy";
import { PasswordRules } from "./PasswordRules";

/** A new password with its rules and a confirmation, as the sign-up and reset artboards draw them. One toggle shows or hides both. */
export function PasswordFields({
  label,
  password,
  onPassword,
  confirm,
  onConfirm,
  tried,
}: {
  label: string;
  password: string;
  onPassword: (value: string) => void;
  confirm: string;
  onConfirm: (value: string) => void;
  /** A save was tried: from then on a space at an end of the new password is said on its field. */
  tried: boolean;
}) {
  const { t } = useI18n();
  const [shown, setShown] = useState(false);
  const rulesId = useId();
  const match = confirm === "" ? "empty" : confirm === password ? "ok" : "bad";
  const Eyes = shown ? EyeOff : Eye;
  const toggle = (
    <button
      type="button"
      onClick={() => setShown(!shown)}
      aria-label={t(shown ? "auth.hidePassword" : "auth.showPassword")}
      aria-pressed={shown}
      className="grid size-11 shrink-0 place-items-center rounded-md text-text-muted focus-visible:outline-2 focus-visible:outline-focus"
    >
      <Eyes aria-hidden className="size-5" />
    </button>
  );
  return (
    <>
      <div className="flex flex-col gap-2">
        <Input
          label={label}
          name="password"
          type={shown ? "text" : "password"}
          autoComplete="new-password"
          required
          value={password}
          onChange={(e) => onPassword(e.target.value)}
          aria-describedby={rulesId}
          error={tried && hasEdgeSpace(password) ? t("auth.edgeSpace") : undefined}
          icon={Lock}
          end={toggle}
        />
        <PasswordRules id={rulesId} password={password} />
      </div>
      <div className="flex flex-col gap-2">
        <Input
          label={t("auth.confirmPassword")}
          name="confirm"
          type={shown ? "text" : "password"}
          autoComplete="new-password"
          required
          value={confirm}
          onChange={(e) => onConfirm(e.target.value)}
          icon={Lock}
          error={match === "bad" ? t("auth.match.bad") : undefined}
        />
        {match !== "bad" && (
          <p aria-live="polite" className={`caption m-0 flex items-center gap-1 ${match === "ok" ? "text-positive" : "text-text-muted"}`}>
            {match === "ok" ? <CircleCheck aria-hidden className="size-3" /> : <Lock aria-hidden className="size-3" />}
            {t(`auth.match.${match}`)}
          </p>
        )}
      </div>
    </>
  );
}
