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
  /** Drawn inside the field box, at its end (a show-password button). The box, not the input, carries the border and the focus ring. */
  end?: ReactNode;
  /** A decorative icon at the start of the field (a lock on a read-only link, a mail on an e-mail field). */
  icon?: LucideIcon;
};

export function Input({ label, hideLabel, hint, error, labelEnd, end, icon: Icon, className, ...rest }: InputProps) {
  return (
    <Field label={label} hideLabel={hideLabel} hint={hint} error={error} labelEnd={labelEnd}>
      {(control) => {
        // The field's hint or error follows the caller's own description (a list of rules), never replaces it.
        const describedBy = [rest["aria-describedby"], control["aria-describedby"]].filter(Boolean).join(" ") || undefined;
        const props = { ...rest, ...control, "aria-describedby": describedBy };
        if (end)
          return (
            <div
              data-slot="input-box"
              className={cn(
                fieldClass(!!error),
                "flex items-center gap-1 pe-2 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus",
                Icon && "gap-2",
              )}
            >
              {Icon && <Icon aria-hidden className="pointer-events-none size-4 shrink-0 text-text-muted" />}
              <input {...props} className={cn("body m-0 h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-[length:inherit] text-text outline-none placeholder:text-text-muted disabled:opacity-(--opacity-disabled)", className)} />
              {end}
            </div>
          );
        const input = <input {...props} className={cn(fieldClass(!!error), Icon && "ps-12", className)} />;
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
