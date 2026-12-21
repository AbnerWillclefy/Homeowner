import { useState } from "react";
import { useI18n, type MessageKey } from "../../../shared/i18n";
import type { FailureField } from "../logic/failureText";

const EMPTY: Record<FailureField, MessageKey> = { email: "auth.empty.email", password: "auth.empty.password", code: "auth.empty.code" };

/**
 * Checks an entry form in the app's words instead of the browser's bubble: the form has `noValidate`, its inputs keep
 * `required` and `type`, and the inputs' `name`s are `FailureField`s. State holds the message's key, so a language
 * switch re-words it.
 */
export function useFieldCheck() {
  const { t } = useI18n();
  const [keys, setKeys] = useState<Partial<Record<FailureField, MessageKey>>>({});
  return {
    /** True when every field is filled and well formed. Else each wrong field gets its message and the first one the focus. */
    check(form: HTMLFormElement): boolean {
      const wrong = [...form.elements].filter((el): el is HTMLInputElement => el instanceof HTMLInputElement && !el.validity.valid);
      setKeys(Object.fromEntries(wrong.map((el) => [el.name, el.validity.valueMissing ? EMPTY[el.name as FailureField] : "auth.failure.invalidInput"])));
      wrong[0]?.focus();
      return wrong.length === 0;
    },
    error(field: FailureField): string | undefined {
      const key = keys[field];
      return key && t(key);
    },
  };
}
