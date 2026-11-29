import type { LucideIcon } from "lucide-react";
import { Button } from "./button";

type EmptyAction = { label: string; onClick: () => void; icon?: LucideIcon };

type EmptyStateProps = {
  icon: LucideIcon;
  title: string;
  message: string;
  /** Pads it 16px by 24px instead of 24px by 48px, for a state that sits among other content on a screen. */
  compact?: boolean;
} & (
  // A `secondaryAction` (a quieter way in, such as "Create from scratch") draws both buttons large and full width.
  | { kind?: "first-use"; action?: EmptyAction; secondaryAction?: EmptyAction }
  | { kind: "no-results"; action?: EmptyAction; secondaryAction?: never }
  // Done is a success, not an absence: nothing to start, so passing an action is a type error.
  | { kind: "done"; action?: never; secondaryAction?: never }
);

/** What shows when there is no data yet. The title is a paragraph, not a heading, so it fits any page outline. */
export function EmptyState({ icon: Icon, title, message, kind = "first-use", compact, action, secondaryAction }: EmptyStateProps) {
  const done = kind === "done";
  const wide = !!secondaryAction;
  const button = (a: EmptyAction, variant: "primary" | "secondary") => (
    <Button variant={variant} size={wide ? "lg" : undefined} icon={a.icon} className={wide ? "w-full" : undefined} onClick={a.onClick}>
      {a.label}
    </Button>
  );
  return (
    <div className={`flex flex-col items-center gap-4 text-center ${compact ? "px-4 py-6" : "px-6 py-12"}`}>
      <span className={`flex size-12 items-center justify-center rounded-full ${done ? "bg-positive-soft text-positive" : "bg-brand-soft text-brand"}`}>
        <Icon className="size-6" aria-hidden />
      </span>
      <p className="section-title m-0">{title}</p>
      <p className="body m-0 max-w-[360px] text-text-muted">{message}</p>
      {(action || secondaryAction) && (
        <div className={`flex flex-col gap-2 ${wide ? "w-full" : ""}`}>
          {action && button(action, kind === "no-results" ? "secondary" : "primary")}
          {secondaryAction && button(secondaryAction, "secondary")}
        </div>
      )}
    </div>
  );
}
