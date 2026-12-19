import { CircleCheck, Clock, Sparkles, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Badge } from "../components/badge";
import { Button, type ButtonProps } from "../components/button";
import { Menu, type MenuProps } from "../components/menu";
import { cn } from "../lib/cn";
import { ChoreIcon, type ChoreCategory } from "./chore-tag";
import { Effort, type EffortProps } from "./effort";

type TaskAction = {
  label: string;
  onClick: () => void;
  variant?: ButtonProps["variant"];
  icon?: LucideIcon;
  loading?: boolean;
  disabled?: boolean;
  /** Names the Task too, such as "Aceitar Lavar a louça"; it starts with `label` so voice control finds the button. */
  ariaLabel?: string;
};

type TaskCardProps = {
  /** The Category's tone and icon; `categoryLabel` is its name, always written in the caption. */
  category: ChoreCategory;
  categoryLabel: string;
  /** The Chore's name, one line. */
  name: string;
  /** Left out when `done`, which draws no Effort. */
  effort?: EffortProps;
  /** Such as "Hoje" or "Concluída às 9:02". */
  caption?: string;
  /** The one-line why. Without it the card has no why row (a Task that is done). */
  why?: string;
  /** Such as "Atrasada há 12 dias": a warning badge with a clock under the meta row, for a Task that waited long. */
  late?: string;
  /** Dashed, the name struck through, and the meta row is a check and the caption alone (no Category, no Effort). */
  done?: boolean;
  /** Opens the whole Task. Without it the name is plain text. */
  onOpen?: () => void;
  /** The ⋯ menu. The consumer decides which items a Task has. */
  menu?: MenuProps;
  /** Shown in place of the menu, such as another Resident's Avatar. */
  trailing?: ReactNode;
  /** Buttons for the Task's state; the consumer decides which. One fills the row, two share it. */
  actions?: TaskAction[];
  /** A line of muted text under the actions, such as why they are disabled. */
  note?: string;
};

/** One Task of the Day Plan. Presentational: which actions it has is the caller's decision. */
export function TaskCard({ category, categoryLabel, name, effort, caption, why, late, done, onOpen, menu, trailing, actions = [], note }: TaskCardProps) {
  return (
    <article
      className={cn(
        "@container relative isolate flex flex-col gap-4 rounded-lg border p-4",
        done ? "border-dashed border-border bg-transparent" : "border-border bg-surface motion-safe:transition-colors duration-(--duration-fast) hover:bg-surface-hover",
      )}
    >
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4">
        <ChoreIcon category={category} size="lg" />
        {/* At large text the row cannot hold icon, name and menu, so the name takes a line of its own below them. */}
        <div className="flex min-w-0 flex-col @max-[12rem]:col-span-3 @max-[12rem]:row-start-2">
          <h3 className={cn("m-0 truncate text-[16px] leading-6 font-semibold", done && "text-text-muted line-through")}>
            {onOpen ? (
              // The button's ::after covers the card, so tapping anywhere but the buttons above it opens the Task.
              <button type="button" onClick={onOpen} className="max-w-full cursor-pointer truncate text-left outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-focus">
                {name}
              </button>
            ) : (
              name
            )}
          </h3>
          <p className="m-0 flex items-center gap-2 overflow-hidden whitespace-nowrap caption text-text-muted">
            {done ? (
              <>
                <CircleCheck aria-hidden className="size-4 shrink-0" />
                <span className="truncate">{caption}</span>
              </>
            ) : (
              <>
                <span className="truncate">{categoryLabel}</span>
                {effort && <Effort {...effort} />}
                {caption && <span className="truncate">{caption}</span>}
              </>
            )}
          </p>
          {late && !done && <Badge tone="warning" icon={Clock} className="mt-1 self-start">{late}</Badge>}
        </div>
        {(menu || trailing) && <div className="relative z-10 col-start-3">{menu ? <Menu {...menu} /> : trailing}</div>}
      </div>
      {why && (
        <p className="m-0 flex items-start gap-2 body text-text-muted">
          <Sparkles aria-hidden className="mt-1 size-4 shrink-0" />
          <span className="line-clamp-1">{why}</span>
        </p>
      )}
      {actions.length > 0 && (
        <div className={cn("relative z-10 grid gap-2", actions.length > 1 ? "grid-cols-2" : "grid-cols-1")}>
          {actions.map(({ label, onClick, ariaLabel, ...rest }) => (
            <Button key={label} size="lg" onClick={onClick} aria-label={ariaLabel} {...rest}>
              {label}
            </Button>
          ))}
        </div>
      )}
      {note && <p className="m-0 caption text-text-muted">{note}</p>}
    </article>
  );
}

export type { TaskAction, TaskCardProps };
