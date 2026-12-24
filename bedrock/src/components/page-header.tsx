import type { LucideIcon } from "lucide-react";
import type { ReactNode, Ref } from "react";
import { cn } from "../lib/cn";
import { Button } from "./button";

type PageHeaderProps = {
  title: string;
  /** A sentence under the title; a node when part of it is bold (an e-mail address). One line on a phone, unless `wrapSubtitle`. */
  subtitle?: ReactNode;
  /** The subtitle wraps instead of being cut at the end of one line, for a screen whose subtitle is a sentence the person must read (sign-in). */
  wrapSubtitle?: boolean;
  /** Goes on the `<h1>`, so an app can link to it or focus it. */
  id?: string;
  /** Ref of the `<h1>`, for moving focus to it on navigation (it gets `tabIndex={-1}`). */
  headingRef?: Ref<HTMLHeadingElement>;
  /** Drawn where the title is (an app's logo). The title stays the screen's one `<h1>`, visually hidden (`sr-only`), so it still names the screen and can take focus. */
  brand?: ReactNode;
  /** A control before the title in the same row, for a phone's back link (it should not shrink: `shrink-0`). */
  back?: ReactNode;
  /** The period control (a month). Shown first on desktop; on a phone it is a full-width row under the title. */
  period?: ReactNode | false;
  /** Secondary actions, after the period and before the primary action. */
  tools?: ReactNode;
  /** The primary action: a `Button` on desktop, a round brand icon button on a phone. */
  action?: { label: string; icon: LucideIcon; onClick: () => void; /** `Button`'s `loading` while the action runs. */ loading?: boolean };
  /** Last in the row, after the primary action (the hide-values eye). */
  trailing?: ReactNode | false;
};

/**
 * The top of a screen: its one `<h1>` (hidden when `brand` is drawn in its place) and subtitle, then the tools. One instance of each control; only CSS moves
 * them, at the `desktop` breakpoint (1024px): one row on desktop, and below it the title with the icon buttons at
 * its end, then the period at full width.
 */
export function PageHeader({ title, brand, subtitle, wrapSubtitle, id, headingRef, back, period, tools, action, trailing }: PageHeaderProps) {
  const icons = tools || action || trailing;
  return (
    <header data-slot="page-header" className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2 gap-y-4 desktop:flex desktop:flex-wrap desktop:items-center desktop:justify-between desktop:gap-x-4">
      <div className={cn("min-w-0 desktop:grow desktop:basis-48", back && "flex items-center gap-2")}>
        {back}
        <div className="min-w-0 flex-1">
          {brand}
          <h1 id={id} ref={headingRef} tabIndex={headingRef ? -1 : undefined} className={cn("page-title my-0", brand && "sr-only")}>
            {title}
          </h1>
          {subtitle && <p className={cn("body my-0 text-text-muted", !wrapSubtitle && "truncate desktop:overflow-visible desktop:whitespace-normal")}>{subtitle}</p>}
        </div>
      </div>
      {/* After the title in the DOM, so a keyboard meets the period first on desktop, where it sits first. */}
      {period && <div className="order-last col-span-2 desktop:order-none desktop:col-span-1 desktop:min-w-44">{period}</div>}
      {icons && (
        <div className="col-start-2 row-start-1 flex flex-nowrap items-center gap-2 desktop:flex-wrap">
          {tools}
          {action && (
            <Button icon={action.icon} loading={action.loading} onClick={action.onClick} className="max-desktop:size-control-lg max-desktop:rounded-full max-desktop:px-0">
              <span className="max-desktop:sr-only">{action.label}</span>
            </Button>
          )}
          {trailing}
        </div>
      )}
    </header>
  );
}

export type { PageHeaderProps };
