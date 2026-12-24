import type { Translate } from "../../../shared/i18n";
import { describeRules, evaluate, hasEdgeSpace, type PasswordPolicy } from "../../../../../shared/auth/passwordPolicy";
import { ruleSentence } from "./ruleText";

/** The sentence for a new password with a space at its start or end, or null. */
export function edgeSpaceMessage(t: Translate, password: string): string | null {
  return hasEdgeSpace(password) ? t("auth.passwordEdgeSpace") : null;
}

/**
 * What the reset form says about a new password before asking Cognito, so a refused one sends no request: the space
 * at an end, else the sentence that states the whole policy when a rule is broken, else null. Cognito stays the
 * authority: a password this accepts can still be refused.
 */
export function newPasswordMessage(t: Translate, policy: PasswordPolicy, password: string): string | null {
  const edgeSpace = edgeSpaceMessage(t, password);
  if (edgeSpace !== null) return edgeSpace;
  if (evaluate(policy, password).every((rule) => rule.met)) return null;
  const rules = ruleSentence(t, describeRules(policy));
  // The rules sentence starts a sentence of its own; here it follows "Use", so its first letter goes lower case.
  return t("forgot.weakPassword", { rules: rules.charAt(0).toLowerCase() + rules.slice(1) });
}
