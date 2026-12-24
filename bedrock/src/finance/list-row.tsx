import { Slot } from "radix-ui";
import type { LucideIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { Button } from "../components/button";
import { cn } from "../lib/cn";
import { Amount } from "./amount";

type RowAction = {
  /** The verb: short, since it is visible text from the tablet breakpoint up, and the accessible name unless `name` is set. */
  label: string;
  /** The accessible name when the item's name is needed ("Mark paid: Rent"); keeps the visible label short. */
  name?: string;
  icon: LucideIcon;
  onClick(): void;
  loading?: boolean;
  disabled?: boolean;
  variant?: "primary" | "secondary";
};

type ListRowProps = Omit<ComponentProps<"div">, "title"> & {
  /** A CategoryIcon or a bank logo. */
  leading?: ReactNode;
  title: string;
  subtitle?: string;
  cents: number;
  income?: boolean;
  /** Under the amount: a Badge or a date. */
  end?: ReactNode;
  locale?: string;
  currency?: string;
  /**
   * Makes the single child (an <a>, a router Link or <button type="button">) the row, at least
   * 48px tall; pass it empty, the row fills it. A button holds phrasing content only, so every
   * inner element here is a span, and `leading` and `end` must be phrasing content too.
   */
  asChild?: boolean;
  /**
   * The one action the list exists for. A sibling of the row, never inside its link: a text
   * Button from the tablet breakpoint up, a 48px icon button below it (CSS only).
   */
  action?: RowAction;
} & ({ hidden?: false; hiddenLabel?: never } | { hidden: true; hiddenLabel: string });

const layout = "-mx-2 grid w-[calc(100%+var(--space-16))] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 px-2 py-2 text-left text-text";
const interactive =
  "min-h-control-lg cursor-pointer rounded-md motion-safe:transition-colors duration-(--duration-fast) ease-standard hover:bg-surface-hover active:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

/** The row bleeds 8px past its list on each side, so the list's container needs at least 8px of inline padding. Dividers belong to the list: wrap rows in `<ul className="divide-y divide-border">`. Kept apart from Core's `Row`, whose padding and height differ. */
export function ListRow({ leading, title, subtitle, cents, income, end, locale, currency, hidden, hiddenLabel, asChild, action, className, children, ...props }: ListRowProps) {
  const money = { cents, income, locale, currency, size: "sm" } as const;
  const body = (
    <>
      <span className="flex">{leading}</span>
      <span className="flex min-w-0 flex-col">
        <span className="body-strong truncate">{title}</span>
        {subtitle && <span className="caption truncate text-text-muted">{subtitle}</span>}
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1 whitespace-nowrap">
        {hidden ? <Amount {...money} hidden hiddenLabel={hiddenLabel} /> : <Amount {...money} />}
        {end && <span className="caption text-text-muted">{end}</span>}
      </span>
    </>
  );
  const row = asChild ? (
    <Slot.Root data-slot="list-row" className={cn(layout, interactive, action && "mx-0 w-auto min-w-0 flex-1", className)} {...props}>
      <Slot.Slottable>{children}</Slot.Slottable>
      {body}
    </Slot.Root>
  ) : (
    <div data-slot="list-row" className={cn(layout, action && "mx-0 w-auto min-w-0 flex-1", className)} {...props}>
      {body}
    </div>
  );
  if (!action) return row;
  return (
    <div className="-mx-2 flex items-center gap-2 pr-2">
      {row}
      <Button
        size="sm"
        variant={action.variant ?? "secondary"}
        icon={action.icon}
        loading={action.loading}
        disabled={action.disabled}
        onClick={action.onClick}
        aria-label={action.name}
        className="shrink-0 max-tablet:size-control-lg max-tablet:rounded-full max-tablet:px-0"
      >
        <span className="max-tablet:sr-only">{action.label}</span>
      </Button>
    </div>
  );
}
