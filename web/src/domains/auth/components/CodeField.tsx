import { useState, type ComponentProps } from "react";
import { Field } from "@homeowner/bedrock";
import { CODE_LENGTH, codeBoxes, codeDigits } from "../logic/code";

type Props = Omit<ComponentProps<"input">, "id" | "type" | "value" | "defaultValue" | "onChange" | "maxLength"> & {
  label: string;
  error?: string;
};

/**
 * The e-mailed code as six boxes (the design's `hm-code`). It is still one real `<input>`, laid transparently over the
 * `aria-hidden` boxes: iOS offers the code from the e-mail on it, and a paste lands in it, and a screen reader meets
 * one field with one label. The boxes only draw what it holds; they take no taps (`pointer-events-none`), so a tap
 * reaches the input. The next empty box has the 2px accent border; the field's focus ring is the input's own.
 */
export function CodeField({ label, error, ...rest }: Props) {
  const [value, setValue] = useState("");
  const next = value.length;
  return (
    <Field label={label} error={error}>
      {(control) => (
        <div className="relative">
          <div aria-hidden="true" className="pointer-events-none grid grid-cols-6 gap-2">
            {codeBoxes(value).map((digit, i) => (
              <span
                key={i}
                className={`body-strong grid h-14 place-items-center rounded-md bg-surface-sunken text-xl tabular-nums text-text ${
                  i === next ? "border-2 border-entry-accent" : error ? "border border-danger" : "border border-border-strong"
                }`}
              >
                {digit}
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
            className="absolute inset-0 size-full cursor-text border-0 bg-transparent p-0 text-base text-transparent caret-transparent"
          />
        </div>
      )}
    </Field>
  );
}
