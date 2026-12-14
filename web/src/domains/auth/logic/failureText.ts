import type { MessageKey, Translate } from "../../../shared/i18n";
import type { CognitoFailure } from "../api/cognito";
import { describeRules, type PasswordPolicy } from "../../../../../shared/auth/passwordPolicy";
import { ruleSentence } from "./ruleText";

const KEY: Record<CognitoFailure["kind"], MessageKey> = {
  "already-registered": "auth.failure.alreadyRegistered",
  "invalid-password": "auth.failure.invalidPassword",
  "invalid-input": "auth.failure.invalidInput",
  "wrong-code": "auth.failure.wrongCode",
  "expired-code": "auth.failure.expiredCode",
  "not-confirmed": "auth.failure.notConfirmed",
  "not-authorized": "auth.failure.notAuthorized",
  "rate-limited": "auth.failure.rateLimited",
  network: "auth.failure.network",
  error: "auth.failure.error",
};

/** The catalog key for a failed Cognito call. Never Cognito's own message. Pure and language-free. */
/** @internal used only by tests or e2e/ */
export function failureKey(failure: CognitoFailure): MessageKey {
  return KEY[failure.kind];
}

export type FailureField = "email" | "password" | "code";

const FIELD: Partial<Record<CognitoFailure["kind"], FailureField>> = {
  "already-registered": "email",
  "invalid-input": "email",
  "invalid-password": "password",
  "wrong-code": "code",
  "expired-code": "code",
};

/** The field a failure is about, or null when it belongs to the whole form. Lets a screen link the field to the message. */
/** @internal used only by tests or e2e/ */
export function failureField(failure: CognitoFailure): FailureField | null {
  return FIELD[failure.kind] ?? null;
}

/**
 * Plain wording for a failed Cognito call in the current language. Call it at render with the
 * failure kept in state, so a language switch changes the words. A refused password carries the
 * policy's rules, which depend on the language too.
 */
/** @internal used only by tests or e2e/ */
export function failureMessage(t: Translate, failure: CognitoFailure, policy: PasswordPolicy): string {
  const params =
    failure.kind === "invalid-password" ? { rules: ruleSentence(t, describeRules(policy)) } : undefined;
  return t(failureKey(failure), params);
}

/** The wording for the failure when it is about this field, else undefined: the field's own error line. */
export function fieldMessage(t: Translate, problem: CognitoFailure | null, field: FailureField, policy: PasswordPolicy): string | undefined {
  return problem !== null && failureField(problem) === field ? failureMessage(t, problem, policy) : undefined;
}

/** The wording for a failure no drawn field owns (a refused sign-in, a lost connection, a field this screen lacks): the form's alert. `fields` are the ones the screen draws. */
export function formMessage(
  t: Translate,
  problem: CognitoFailure | null,
  policy: PasswordPolicy,
  fields: readonly FailureField[],
): string | undefined {
  if (problem === null) return undefined;
  const field = failureField(problem);
  return field === null || !fields.includes(field) ? failureMessage(t, problem, policy) : undefined;
}
