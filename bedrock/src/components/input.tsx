import type { LucideIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../lib/cn";
import { Field, fieldClass } from "./field";

export type InputProps = Omit<ComponentProps<"input">, "id"> & {
  label: string;
  hideLabel?: boolean;
  hint?: string;
  error?: string;
  labelEnd?: ReactNode;
  /** A decorative icon at the start of the field (a lock on a read-only link). */
  icon?: LucideIcon;
};

export function Input({ label, hideLabel, hint, error, labelEnd, icon: Icon, className, ...rest }: InputProps) {
  return (
    <Field label={label} hideLabel={hideLabel} hint={hint} error={error} labelEnd={labelEnd}>
      {(control) => {
        const input = <input {...rest} {...control} className={cn(fieldClass(!!error), Icon && "ps-11", className)} />;
        if (!Icon) return input;
        return (
          <div className="relative">
            <Icon aria-hidden className="pointer-events-none absolute start-4 top-1/2 size-4 -translate-y-1/2 text-text-muted" />
            {input}
          </div>
        );
      }}
    </Field>
  );
}
