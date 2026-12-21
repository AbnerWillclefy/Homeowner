import type { LucideIcon } from "lucide-react";
import { ToggleGroup } from "radix-ui";
import { cn } from "../lib/cn";

export type SegmentedControlProps = {
  /** The group's accessible name. */
  label: string;
  /** 2 to 5 short options. */
  /** `ariaLabel` names an item whose text is only a digit, such as "Muito leve" for 1. */
  options: { value: string; label: string; ariaLabel?: string; icon?: LucideIcon }[];
  value: string;
  onValueChange: (value: string) => void;
  /** Full width, items share the space. */
  block?: boolean;
  /** Draws only each option's `icon` in a 44px item; the label stays its accessible name. Every option needs an icon. */
  iconOnly?: boolean;
  /** Every item is inert; the selection stays as it was. */
  disabled?: boolean;
  /** Items stay 32px tall on a phone too (42px overall, still a 48px hit area), for a control inside a Card. */
  compact?: boolean;
};

export function SegmentedControl({ label, options, value, onValueChange, block, iconOnly, disabled, compact }: SegmentedControlProps) {
  return (
    <ToggleGroup.Root
      type="single"
      loop
      data-slot="segmented-control"
      aria-label={label}
      value={value}
      // Radix sends "" when the active item is pressed again; one option stays selected.
      onValueChange={(next) => next && onValueChange(next)}
      className={cn(
        "inline-flex items-center gap-1 rounded-full border border-transparent bg-surface-sunken p-1",
        block && "flex w-full",
      )}
    >
      {options.map((o) => (
        <ToggleGroup.Item
          key={o.value}
          value={o.value}
          disabled={disabled}
          // Phone: 38 + 4px padding + 1px border on each side = 48 overall.
          // shortcut: active pill fades instead of sliding, add a measured sliding indicator if design asks
          className={cn(
            "touch-target body-strong h-control-sm rounded-full px-4 text-text-muted outline-none",
            !compact && "max-tablet:h-[38px]",
            "motion-safe:transition-colors duration-(--duration-base) ease-standard",
            "hover:bg-surface-hover active:bg-surface-hover focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-(--opacity-disabled)",
            "data-[state=on]:bg-surface-raised data-[state=on]:text-text data-[state=on]:shadow-[0_0_0_1px_var(--border-strong)]",
            // 8px is only the least: the items share the width, and three pt-BR words fit at 320px.
            block && "flex-1 px-2",
            o.icon && "inline-flex items-center justify-center gap-2",
            iconOnly && "w-11 flex-none px-0",
          )}
          aria-label={o.ariaLabel ?? (iconOnly ? o.label : undefined)}
        >
          {o.icon && <o.icon aria-hidden className="size-4 shrink-0" />}
          {!(iconOnly && o.icon) && o.label}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}

export type MultiSegmentedControlProps = {
  /** The group's accessible name. */
  label: string;
  /** `ariaLabel` is the item's name when its text is short ("seg" for "segunda-feira"). */
  options: { value: string; label: string; ariaLabel?: string }[];
  /** The pressed options; none is allowed. */
  value: string[];
  onValueChange: (value: string[]) => void;
  /** Full width, items share the space. */
  block?: boolean;
  disabled?: boolean;
  /** See `SegmentedControl`'s `compact`. */
  compact?: boolean;
};

/** A SegmentedControl where any number of options is pressed, for a choice such as the weekdays of a collection. Items are toggle buttons (`aria-pressed`). */
export function MultiSegmentedControl({ label, options, value, onValueChange, block, disabled, compact }: MultiSegmentedControlProps) {
  return (
    <ToggleGroup.Root
      type="multiple"
      loop
      data-slot="segmented-control"
      aria-label={label}
      value={value}
      onValueChange={onValueChange}
      className={cn("inline-flex items-center gap-1 rounded-full border border-transparent bg-surface-sunken p-1", block && "flex w-full")}
    >
      {options.map((o) => (
        <ToggleGroup.Item
          key={o.value}
          value={o.value}
          disabled={disabled}
          className={cn(
            "touch-target body-strong h-control-sm min-w-0 rounded-full px-0 text-text-muted outline-none",
            !compact && "max-tablet:h-[38px]",
            "motion-safe:transition-colors duration-(--duration-base) ease-standard",
            "hover:bg-surface-hover active:bg-surface-hover focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-(--opacity-disabled)",
            "data-[state=on]:bg-surface-raised data-[state=on]:text-text data-[state=on]:shadow-[0_0_0_1px_var(--border-strong)]",
            block && "flex-1",
          )}
        >
          {/* The full name is text, not aria-label: axe's label-content-name-mismatch fails "segunda-feira" read for "seg". */}
          {o.ariaLabel ? (
            <>
              <span aria-hidden>{o.label}</span>
              <span className="sr-only">{o.ariaLabel}</span>
            </>
          ) : (
            o.label
          )}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}
