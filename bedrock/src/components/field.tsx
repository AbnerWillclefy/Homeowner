import { TriangleAlert } from "lucide-react";
import { useId, type ReactNode } from "react";
import { cn } from "../lib/cn";

type ControlProps = { id: string; "aria-labelledby": string;"aria-describedby"?: string; "aria-invalid"?: true };

/** Shared by Input, MoneyInput and Select: label above, hint below, an error that replaces the hint. */
export function Field({
  label,
  hideLabel,
  hint,
  error,
  labelEnd,
  children,
}: {
  label: string;
  /** Keeps the label for screen readers only, for a field whose value already says what it is. */
  hideLabel?: boolean;
  hint?: string;
  error?: string;
  /** Drawn at the end of the label's row, outside the `<label>` (a character counter). */
  labelEnd?: ReactNode;
  children: (control: ControlProps) => ReactNode;
}) {
  const uid = useId();
  const hintId = `${uid}-hint`;
  const errorId = `${uid}-error`;
  const describedBy = error ? errorId : hint ? hintId : undefined;
  const labelEl = (
    <label id={`${uid}-label`} htmlFor={uid} className={cn("label m-0 text-text-muted", hideLabel && "sr-only")}>
      {label}
    </label>
  );
  return (
    <div data-slot="field" className="flex flex-col gap-2">
      {labelEnd ? (
        <div className="flex items-baseline justify-between gap-2">
          {labelEl}
          <span className="caption shrink-0 text-text-muted">{labelEnd}</span>
        </div>
      ) : (
        labelEl
      )}
      {children({ id: uid, "aria-labelledby": `${uid}-label`, "aria-describedby": describedBy, "aria-invalid": error ? true : undefined })}
      {error ? (
        <p id={errorId} role="alert" className="caption m-0 flex items-start gap-1 text-danger">
          <TriangleAlert aria-hidden className="size-4 shrink-0" />
          {error}
        </p>
      ) : hint ? (
        <p id={hintId} className="caption m-0 text-text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/** pointer-coarse:text-base is 16px on touch screens: iOS Safari zooms into fields under 16px on focus. */
export const fieldClass = (invalid: boolean) =>
  cn(
    "body m-0 w-full rounded-md border bg-surface-sunken px-4 text-text placeholder:text-text-muted",
    "h-control-md pointer-coarse:h-control-lg pointer-coarse:text-base max-tablet:h-control-lg max-tablet:text-base",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
    "disabled:opacity-(--opacity-disabled)",
    invalid ? "border-danger" : "border-border-strong",
  );
