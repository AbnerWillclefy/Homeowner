import { Check } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "../lib/cn";
import { PageHeader } from "./page-header";

type EntryLayoutProps = {
  /** Drawn on the hero block, above the panel on a phone and beside it on desktop. The app passes its own `aria-hidden` SVG. */
  illustration: ReactNode;
  /** The screen's one `<h1>`. Long titles wrap. */
  title: string;
  subtitle?: ReactNode;
  /** The form. */
  children: ReactNode;
  /** After the form: the links, and the app's `Preferences`. Headings in it start at `h2`. */
  footer?: ReactNode;
  /** Names the step on show. A new value remounts the panel, which runs the step transition, and moves focus to the new heading. */
  stepKey?: string;
  /** The step is finished: a check badge pops in on the illustration. */
  celebrate?: boolean;
};

/**
 * The page of the sign-in, sign-up and confirmation screens of both apps. It takes no app strings or colours: the
 * hero block is `hero`, the badge is `entry-accent`, which an app may override. One column on a phone, two on desktop.
 * Focus goes to the `<h1>` on mount and whenever `stepKey` changes, because a step is a new screen to a screen reader.
 */
export function EntryLayout({ illustration, title, subtitle, children, footer, stepKey, celebrate }: EntryLayoutProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), [stepKey]);
  return (
    // min-h-dvh, not a fixed height: the soft keyboard and large text scroll the page.
    <div data-slot="entry-layout" className="flex min-h-dvh flex-col gap-4 bg-bg text-text desktop:flex-row desktop:p-4">
      <div className="relative flex h-56 shrink-0 items-center justify-center overflow-hidden rounded-b-3xl bg-hero p-6 max-desktop:landscape:h-32 desktop:h-auto desktop:flex-1 desktop:rounded-3xl desktop:p-12 [&>svg]:max-h-full [&>svg]:w-auto">
        {illustration}
        {celebrate && (
          <span
            aria-hidden
            className="absolute right-6 top-6 grid size-12 place-items-center rounded-full bg-entry-accent text-on-entry-accent ring-4 ring-entry-accent-soft motion-safe:animate-in motion-safe:zoom-in-50 motion-safe:fade-in-0 duration-(--duration-slow)"
          >
            <Check className="size-6" />
          </span>
        )}
      </div>
      <main className="flex flex-1 flex-col items-center justify-center px-4 pb-8 desktop:px-8 desktop:py-12">
        <div className="flex w-full max-w-100 flex-col gap-6">
          <div
            key={stepKey}
            className={cn("flex flex-col gap-6", "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2 duration-(--duration-base)")}
          >
            <PageHeader title={title} subtitle={subtitle} wrapSubtitle headingRef={heading} />
            {children}
          </div>
          {footer && <footer className="flex flex-col items-center gap-4 text-center text-text-muted">{footer}</footer>}
        </div>
      </main>
    </div>
  );
}

export type { EntryLayoutProps };
