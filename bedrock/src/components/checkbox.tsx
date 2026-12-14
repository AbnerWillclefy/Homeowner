import { Checkbox as CheckboxPrimitive } from "radix-ui";
import { Check } from "lucide-react";
import { useId, type ComponentProps } from "react";
import { cn } from "../lib/cn";

type CheckboxProps = Omit<ComponentProps<typeof CheckboxPrimitive.Root>, "id" | "children" | "aria-label"> & {
  /** Required: what is checked, tied to the box by a native label. */
  label: string;
  /** Hides the label visually (it stays for screen readers) when a row's own text already names it. */
  hideLabel?: boolean;
  /** A muted second line (a Chore's facts), read with the label and wrapped, never truncated. */
  caption?: string;
  /** A 48px row instead of 56px, for a checkbox inside a Card. */
  compact?: boolean;
};

export function Checkbox({ label, hideLabel, caption, compact, className, ...props }: CheckboxProps) {
  const id = useId();
  const captionId = `${id}-caption`;
  return (
    <div className={cn("flex items-center gap-4", caption ? "py-2" : "", compact ? "min-h-12" : "min-h-14")}>
      <CheckboxPrimitive.Root
        id={id}
        aria-describedby={caption ? captionId : undefined}
        className={cn(
          "touch-target inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-sm border border-border-strong bg-surface-sunken text-on-brand outline-none motion-safe:transition-colors duration-(--duration-fast) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-(--opacity-disabled) data-[state=checked]:border-brand data-[state=checked]:bg-brand",
          className,
        )}
        {...props}
      >
        <CheckboxPrimitive.Indicator>
          <Check className="size-4" strokeWidth={3} aria-hidden="true" />
        </CheckboxPrimitive.Indicator>
      </CheckboxPrimitive.Root>
      <div className={cn("min-w-0 flex-1", hideLabel && "sr-only")}>
        <label htmlFor={id} className={hideLabel ? "sr-only" : "body m-0 block text-text [overflow-wrap:anywhere]"}>
          {label}
        </label>
        {caption && (
          <p id={captionId} className="caption m-0 text-text-muted [overflow-wrap:anywhere]">
            {caption}
          </p>
        )}
      </div>
    </div>
  );
}

export type { CheckboxProps };
