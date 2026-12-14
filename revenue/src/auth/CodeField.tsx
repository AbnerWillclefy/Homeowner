import { Field } from "@homeowner/bedrock";
import { useState, type ComponentProps } from "react";
import { CODE_LENGTH, codeDigits } from "./code";

type Props = Omit<ComponentProps<"input">, "id" | "type" | "value" | "defaultValue" | "onChange" | "maxLength"> & { label: string; error?: string };

/**
 * The e-mailed code as six boxes (the artboards' `en-code`). It is still one real `<input>` laid transparently over the
 * `aria-hidden` boxes, so iOS offers the code from the e-mail, a paste lands in it and a screen reader meets one labelled field.
 * The boxes only draw what it holds and take no taps. The next empty box has the 2px border.
 */
export function CodeField({ label, error, ...rest }: Props) {
  const [value, setValue] = useState("");
  return (
    <Field label={label} error={error}>
      {(control) => (
        <div className="relative">
          <div aria-hidden="true" className="pointer-events-none grid grid-cols-6 gap-2">
            {Array.from({ length: CODE_LENGTH }, (_, i) => (
              <span
                key={i}
                className={`body-strong grid h-14 place-items-center rounded-md bg-surface-sunken text-xl tabular-nums text-text ${
                  i === value.length ? "border-2 border-brand" : error ? "border border-danger" : "border border-border-strong"
                }`}
              >
                {value[i] ?? ""}
              </span>
            ))}
          </div>
          <input
            {...rest}
            {...control}
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            maxLength={CODE_LENGTH}
            autoCapitalize="none"
            spellCheck={false}
            value={value}
            onChange={(event) => setValue(codeDigits(event.target.value))}
            onPaste={(event) => {
              // maxLength cuts a paste before onChange sees it, so "193 027" would lose its last digit: sanitise first.
              event.preventDefault();
              setValue(codeDigits(event.clipboardData.getData("text")));
            }}
            className="absolute inset-0 size-full cursor-text rounded-md border-0 bg-transparent p-0 text-base text-transparent caret-transparent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          />
        </div>
      )}
    </Field>
  );
}
