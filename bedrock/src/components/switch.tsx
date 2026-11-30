import { Switch as SwitchPrimitive } from "radix-ui";
import { useId, type ComponentProps, type ReactNode } from "react";
import { cn } from "../lib/cn";

type SwitchProps = Omit<ComponentProps<typeof SwitchPrimitive.Root>, "id" | "children" | "aria-label"> & {
  /** Required: what is on, tied to the switch by a native label. */
  label: string;
  /** A tile or icon before the label, for a row that names what the switch controls. Decoration. */
  leading?: ReactNode;
  /** A second line under the label, read as the switch's description. */
  caption?: string;
};

export function Switch({ label, leading, caption, className, ...props }: SwitchProps) {
  const id = useId();
  const captionId = `${id}-caption`;
  return (
    <div className={cn("flex min-h-control-lg items-center justify-between gap-4", (leading || caption) && "min-h-14 py-2")}>
      {leading || caption ? (
        <div className="flex min-w-0 flex-1 items-center gap-4">
          {leading}
          <span className="flex min-w-0 flex-col">
            <label htmlFor={id} className="body-strong text-text">
              {label}
            </label>
            {caption && (
              <span id={captionId} className="caption text-text-muted">
                {caption}
              </span>
            )}
          </span>
        </div>
      ) : (
        <label htmlFor={id} className="body text-text">
          {label}
        </label>
      )}
      <SwitchPrimitive.Root
        id={id}
        aria-describedby={caption ? captionId : undefined}
        className={cn(
          "touch-target inline-flex h-6 w-10 shrink-0 cursor-pointer items-center rounded-full border border-border-strong bg-surface-sunken outline-none motion-safe:transition-colors duration-(--duration-base) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-(--opacity-disabled) data-[state=checked]:border-brand data-[state=checked]:bg-brand",
          className,
        )}
        {...props}
      >
        <SwitchPrimitive.Thumb className="block size-4 translate-x-1 rounded-full bg-text-muted motion-safe:transition-transform duration-(--duration-base) data-[state=checked]:translate-x-5 data-[state=checked]:bg-on-brand" />
      </SwitchPrimitive.Root>
    </div>
  );
}

export type { SwitchProps };
