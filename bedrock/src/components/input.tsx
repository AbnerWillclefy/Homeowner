import type { ComponentProps, ReactNode } from "react";
import { cn } from "../lib/cn";
import { Field, fieldClass } from "./field";

export type InputProps = Omit<ComponentProps<"input">, "id"> & { label: string; hideLabel?: boolean; hint?: string; error?: string; labelEnd?: ReactNode };

export function Input({ label, hideLabel, hint, error, labelEnd, className, ...rest }: InputProps) {
  return (
    <Field label={label} hideLabel={hideLabel} hint={hint} error={error} labelEnd={labelEnd}>
      {(control) => <input {...rest} {...control} className={cn(fieldClass(!!error), className)} />}
    </Field>
  );
}
