import { Slot } from "radix-ui";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../lib/cn";

/** The card that holds Rows (`hm-list`): surface, border, rows split by a border. */
export function List({ className, ...props }: ComponentProps<"ul">) {
  return <ul data-slot="list" className={cn("list-none divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface p-0", className)} {...props} />;
}

type RowProps = Omit<ComponentProps<"li">, "title"> & {
  /** A tile, an Avatar or an icon. A Row with one is 64px tall; without, 56px. */
  leading?: ReactNode;
  title: string;
  /** Drawn right after the title, which truncates first (a tag such as "You"). */
  badge?: ReactNode;
  /** A string, or a node with an icon; it stays on one line. */
  caption?: ReactNode;
  trailing?: ReactNode;
  /** A node on its own line under the caption, such as a `Badge` ("Aguarda dia melhor"); the row grows by its height. */
  below?: ReactNode;
  /**
   * Makes the single child (an <a>, a router Link or <button type="button">) the row's grid; pass it empty.
   * A button holds phrasing content only, so `leading` and `trailing` must be phrasing content too.
   */
  asChild?: boolean;
};

// Inset ring: the List clips what a row draws outside itself; the first and last rows follow its corners.
const interactive =
  "in-[li:first-child]:rounded-t-lg in-[li:last-child]:rounded-b-lg w-full cursor-pointer text-left motion-safe:transition-colors duration-(--duration-fast) ease-standard hover:bg-surface-hover active:bg-surface-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus";

// Large text only, where an ellipsis would cut the words. The media query's em is the browser's font size (never matched
// at the default one from 320px up); the container's rem also follows iOS Dynamic Type, which media queries do not.
const oneLine = "truncate max-[20em]:whitespace-normal max-[20em]:wrap-anywhere @max-[12rem]:whitespace-normal @max-[12rem]:wrap-anywhere";

/**
 * One row (`hm-item`) of a List. Only valid inside a `List`: its root is an `<li>`. Title and caption stay on one line,
 * and wrap at large text.
 */
export function Row({ leading, title, badge, caption, below, trailing, asChild, className, children, ...props }: RowProps) {
  const grid = cn(
    "grid items-center gap-4 px-4 py-2 text-text",
    leading ? "min-h-16 grid-cols-[auto_minmax(0,1fr)_auto]" : "min-h-14 grid-cols-[minmax(0,1fr)_auto]",
  );
  const body = (
    <>
      {leading && <span className="flex">{leading}</span>}
      <span className="flex min-w-0 flex-col">
        {badge ? (
          <span className="flex min-w-0 items-center gap-2">
            <span className={cn("body-strong", oneLine)}>{title}</span>
            {badge}
          </span>
        ) : (
          <span className={cn("body-strong", oneLine)}>{title}</span>
        )}
        {caption && <span className={cn("caption text-text-muted", oneLine)}>{caption}</span>}
        {below && <span className="mt-1 flex">{below}</span>}
      </span>
      {trailing && <span className="flex shrink-0 items-center">{trailing}</span>}
    </>
  );
  if (!asChild)
    return (
      <li data-slot="row" className={cn("@container m-0", grid, className)} {...props}>
        {body}
      </li>
    );
  // The grid sits on the child, so the whole row is the target; the li only holds it.
  return (
    <li data-slot="row" className={cn("@container m-0", className)} {...props}>
      <Slot.Root className={cn(grid, interactive)}>
        <Slot.Slottable>{children}</Slot.Slottable>
        {body}
      </Slot.Root>
    </li>
  );
}
