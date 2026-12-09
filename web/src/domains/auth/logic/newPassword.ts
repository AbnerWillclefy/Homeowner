import type { Translate } from "../../../shared/i18n";
import { describeRules, evaluate, type PasswordPolicy } from "../../../../../shared/auth/passwordPolicy";
import { ruleSentence } from "./ruleText";

/**
 * The sentence that states the whole password policy when a new password breaks any rule, or null when it meets them all. The reset form
 * runs it before asking Cognito, so a weak password sends no request. Cognito stays the authority: a password this
 * accepts can still be refused.
 */
export function weakPasswordMessage(t: Translate, policy: PasswordPolicy, password: string): string | null {
  if (evaluate(policy, password).every((rule) => rule.met)) return null;
  const rules = ruleSentence(t, describeRules(policy));
  // The rules sentence starts a sentence of its own; here it follows "Use", so its first letter goes lower case.
  return t("forgot.weakPassword", { rules: rules.charAt(0).toLowerCase() + rules.slice(1) });
}
