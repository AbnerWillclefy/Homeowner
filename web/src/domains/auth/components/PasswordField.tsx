import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Eye, EyeOff, Lock } from "lucide-react";
import { Button, Input, type InputProps } from "@homeowner/bedrock";
import { useI18n } from "../../../shared/i18n";

type Props = Omit<InputProps, "type" | "defaultValue" | "value" | "onChange" | "ref" | "end">;

/**
 * A password field with a lock at its start and an icon button, inside the field's box, that shows or hides what is typed. Bedrock's
 * `Input` draws the label, hint and error; every other attribute is passed through.
 * The input stays uncontrolled and is never remounted, so toggling cannot lose the typed value.
 */
export function PasswordField(props: Props) {
  const { t } = useI18n();
  const [shown, setShown] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // The screens own onSubmit, so listen on the form: a submit puts the field back to hidden.
  useEffect(() => {
    const form = inputRef.current?.form;
    if (!form) return;
    const hide = () => setShown(false);
    form.addEventListener("submit", hide);
    return () => form.removeEventListener("submit", hide);
  }, []);

  function toggle() {
    const input = inputRef.current;
    const start = input?.selectionStart ?? null;
    const end = input?.selectionEnd ?? null;
    // Commit the type change now: some browsers reset the caret when it changes, so put it back after.
    flushSync(() => setShown(!shown));
    if (input && start !== null && end !== null && document.activeElement === input) {
      input.setSelectionRange(start, end);
    }
  }

  const Icon = shown ? EyeOff : Eye;

  return (
    <Input
      icon={Lock}
      {...props}
      ref={inputRef}
      type={shown ? "text" : "password"}
      autoCapitalize={shown ? "none" : props.autoCapitalize}
      autoCorrect={shown ? "off" : props.autoCorrect}
      spellCheck={shown ? false : props.spellCheck}
      end={
        // A mousedown would move focus off the input; keyboard users still reach the button by Tab.
        <Button
          variant="ghost"
          size="sm"
          className="size-control-sm! shrink-0 rounded-full bg-surface-hover px-0 text-text-muted"
          aria-label={t("auth.showPassword")}
          aria-pressed={shown}
          onMouseDown={(e) => e.preventDefault()}
          onClick={toggle}
        >
          <Icon aria-hidden="true" size={16} className="shrink-0" />
        </Button>
      }
    />
  );
}
