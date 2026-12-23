import type { ReactNode } from "react";
import { cn } from "../lib/cn";

type DescriptionListItem = { label: string; value: ReactNode; total?: boolean };

type DescriptionListProps = {
  items: DescriptionListItem[];
  /** Rows separated by hairlines, with the values in strong weight, as the Task Sheet draws its facts. */
  divided?: boolean;
  className?: string;
};

/** Takes nodes as values so Finance's Amount slots in without Core importing it. */
export function DescriptionList({ items, divided, className }: DescriptionListProps) {
  // An empty <dl> is invalid, so render nothing.
  if (items.length === 0) return null;
  return (
    <dl className={cn("body m-0 grid grid-cols-[minmax(min-content,1fr)_auto] gap-x-4 tabular-nums", divided ? "gap-y-0" : "gap-y-2", className)}>
      {items.map(({ label, value, total }, index) => (
        // Index key: labels can repeat. The div keeps dt and dd paired and lets the total's border span both columns.
        <div key={index} className={cn("col-span-2 grid grid-cols-subgrid", divided && "py-2 not-first:border-t not-first:border-border", total && "body-strong border-t border-border pt-2 text-text")}>
          <dt className={cn("min-w-0 break-words", !total && "text-text-muted")}>{label}</dt>
          <dd className={cn("m-0 flex items-center justify-end gap-2 text-right wrap-anywhere", divided && "body-strong")}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export type { DescriptionListItem, DescriptionListProps };
