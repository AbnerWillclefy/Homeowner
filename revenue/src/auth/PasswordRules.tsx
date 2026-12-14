import { Circle, CircleCheck } from "lucide-react";
import { config } from "../config";
import { useI18n } from "../shared/i18n/I18nProvider";
import { evaluate } from "../../../shared/auth/passwordPolicy";

export const meetsPolicy = (password: string) => evaluate(config.passwordPolicy, password).every((rule) => rule.met);

/** The pool's password rules, each ticked as the password meets it. `id` lets a field point `aria-describedby` at the list. */
export function PasswordRules({ id, password }: { id: string; password: string }) {
  const { t } = useI18n();
  return (
    <ul id={id} aria-label={t("auth.rules")} className="grid grid-cols-2 gap-x-2 gap-y-1">
      {evaluate(config.passwordPolicy, password).map((rule) => (
        <li key={rule.id} className={`caption flex items-center gap-1 ${rule.met ? "text-positive" : "text-text-muted"}`}>
          {rule.met ? <CircleCheck className="size-3 shrink-0" aria-hidden /> : <Circle className="size-3 shrink-0" aria-hidden />}
          <span>{t(`auth.rule.${rule.id}`, { count: config.passwordPolicy.minimumLength })}</span>
          {rule.met && <span className="sr-only">{` (${t("auth.rule.met")})`}</span>}
        </li>
      ))}
    </ul>
  );
}
