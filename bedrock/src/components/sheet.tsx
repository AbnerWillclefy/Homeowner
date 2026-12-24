import { X } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Drawer } from "vaul";
import { useMediaQuery } from "../lib/use-media-query";
import { Button } from "./button";
import { ToastHostContext } from "./toast";

type SheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Focus returns to it on close. */
  trigger?: ReactNode;
  /** For a Sheet opened without `trigger`: focus returns to this element on close. */
  returnFocusRef?: RefObject<HTMLElement | null>;
  title: string;
  /** The title element, for moving focus to it when an open Sheet changes what it says. Passing it makes the title focusable. */
  titleRef?: RefObject<HTMLHeadingElement | null>;
  subtitle?: string;
  /** A small muted line above the title (a label with an icon, "Resumo da semana"). Not part of the dialog's name. */
  eyebrow?: ReactNode;
  /** Read by screen readers on the close button. */
  closeLabel: string;
  /** Nothing to draw (an empty body) leaves the body band out. */
  children?: ReactNode;
  /** The primary action, pinned to the bottom and full width. */
  footer?: ReactNode;
  /** Drawn before the title block (a large icon). */
  leading?: ReactNode;
  /** Drawn before the close button (a ⋯ `Menu`). */
  tools?: ReactNode;
  /**
   * `inline` puts `leading` beside the title; `stacked` puts it above and centres the title and subtitle, with `tools` and
   * the ✕ on their own row at the top right, and they scroll with the body and the footer. Default `inline`.
   */
  headerLayout?: "inline" | "stacked";
  /** False while a write is in flight: no drag, no Escape, no tap outside, and the close button is disabled. Default true. */
  dismissible?: boolean;
  /** False draws no ✕: a footer button is the way out. Escape and drag still close it. Default true. */
  closeButton?: boolean;
  /** `full` is 92% of a phone's height; `auto` is the content's height, up to 90%. Default `auto`. */
  size?: "auto" | "full";
};

/** The round filled icon button the artboards draw for the ✕ and the ⋯. */
const ROUND = "size-control-sm! rounded-full px-0 bg-surface-hover border-transparent";
const overlay = "fixed inset-0 z-(--z-overlay) bg-scrim";
const content = "fixed z-(--z-overlay) flex flex-col bg-surface-raised text-text shadow-(--shadow-overlay) outline-none";

/**
 * A side panel from the tablet breakpoint up, a bottom drawer below it.
 * Crossing the breakpoint while open swaps the tree, so focus restarts in the new one.
 * While open it hosts the `ToastProvider`'s viewport. With a footer the toasts take their own room above it, after the
 * body in Tab order; without one they float in their usual place, between the header and the body.
 */
export function Sheet({ open, onOpenChange, trigger, returnFocusRef, title, titleRef, subtitle, eyebrow, closeLabel, children, footer, leading, tools, headerLayout = "inline", dismissible = true, closeButton = true, size = "auto" }: SheetProps) {
  // Duplicates --bp-tablet in tokens.css: matchMedia cannot read custom properties.
  const wide = useMediaQuery("(min-width: 768px)");
  const T = wide ? DialogPrimitive : Drawer;
  const panelRef = useRef<HTMLDivElement>(null);
  // State, not a ref: the panel mounts after the first effect. On `open`, not on mount: a closing Sheet lingers for its exit.
  const [toastHost, setToastHost] = useState<HTMLDivElement | null>(null);
  const hostToasts = useContext(ToastHostContext);
  useEffect(() => {
    if (open && toastHost) return hostToasts?.(toastHost);
  }, [open, toastHost, hostToasts]);
  // vaul slides the drawer with a keyframe animation and ignores reduced motion, so motion-reduce:animate-none! stops it (WCAG 2.3.3).
  const panel = wide
    ? "inset-y-0 right-0 w-panel max-w-full rounded-l-xl motion-safe:duration-(--duration-slow) motion-safe:data-[state=open]:animate-in motion-safe:data-[state=open]:slide-in-from-right motion-safe:data-[state=open]:ease-standard motion-safe:data-[state=closed]:animate-out motion-safe:data-[state=closed]:slide-out-to-right motion-safe:data-[state=closed]:ease-exit"
    : `inset-x-0 bottom-0 ${size === "full" ? "h-[92dvh] max-h-[92dvh]" : "max-h-[90dvh]"} rounded-t-xl motion-reduce:transition-none! motion-reduce:animate-none!`;
  const inset = wide ? "px-6" : "px-4";
  const stacked = headerLayout === "stacked";
  const actions = (
    <>
      {tools}
      {closeButton && (
        <T.Close asChild>
          <Button variant="secondary" size="sm" className={ROUND} disabled={!dismissible}>
            <X className="size-4" aria-hidden />
            <span className="sr-only">{closeLabel}</span>
          </Button>
        </T.Close>
      )}
    </>
  );
  const keep = dismissible ? {} : { onInteractOutside: (event: Event) => event.preventDefault() };
  // Radix hears Escape before the field does, so a search with text would close the Sheet instead of clearing.
  const onEscapeKeyDown = (event: KeyboardEvent) => {
    const { target } = event;
    if (!dismissible || (target instanceof HTMLInputElement && target.type === "search" && target.value)) event.preventDefault();
  };

  // With a footer, `data-toast-dock` puts the viewport in the flow (toast.tsx), so it takes room and covers no button.
  // Stacked, the panel scrolls as one, so it sticks to the bottom until its own place comes into view.
  // vaul: a swipe on a Toast must not drag the drawer.
  const toasts = (
    <div ref={setToastHost} data-vaul-no-drag="" data-toast-dock={footer ? "" : undefined} className={footer ? (stacked ? "sticky bottom-0" : "min-h-0 overflow-y-auto") : undefined} />
  );

  const inner = (
    <>
      <header className={`flex ${stacked ? "flex-col items-center gap-4" : "items-start justify-between gap-4"} ${inset} ${stacked ? "pt-6" : "pt-4"} pb-2 tablet:pt-6`}>
        {leading}
        <div className={`flex min-w-0 ${stacked ? "flex-col items-center gap-2 text-center" : "flex-1 flex-col gap-1"}`}>
          {eyebrow && <span data-slot="section-heading" className="label flex items-center gap-1 text-text-muted">{eyebrow}</span>}
          <T.Title ref={titleRef} tabIndex={titleRef ? -1 : undefined} className="section-title m-0">{title}</T.Title>
          {subtitle && <T.Description className="body m-0 text-text-muted">{subtitle}</T.Description>}
        </div>
        {/* Drawn above by CSS only, so Tab and screen readers still meet the title first. */}
        {stacked && (tools || closeButton) ? <div className="order-first flex gap-2 self-end">{actions}</div> : actions}
      </header>
      {!footer && toasts}
      {/* Short of height with a docked Toast (keyboard open), the body gives way first, down to room for a field; then the Toast's box scrolls. */}
      {children && <div className={`min-h-0 flex-1 shrink-999 overflow-y-auto [&:has(+[data-toast-dock]_li)]:min-h-[min(4rem,15dvh)] ${inset} pt-2 ${footer ? "pb-2" : "pb-6"}`}>{children}</div>}
      {footer && toasts}
      {footer && <footer className={`flex flex-col gap-2 ${inset} ${children ? "pt-2" : "pt-4"} pb-8 tablet:pb-6`}>{footer}</footer>}
    </>
  );

  return (
    <T.Root open={open} onOpenChange={onOpenChange} {...(wide ? {} : { dismissible })}>
      {trigger && <T.Trigger asChild>{trigger}</T.Trigger>}
      <T.Portal>
        <T.Overlay data-slot="scrim" className={overlay} />
        <T.Content data-slot="sheet" ref={panelRef} className={`${content} ${panel}`}
          // vaul keeps focus on the opener unless told otherwise; the panel itself takes it, so a keyboard or screen reader starts at its title.
          onOpenAutoFocus={(event: Event) => {
            event.preventDefault();
            panelRef.current?.focus();
          }}
          onCloseAutoFocus={(event: Event) => {
            if (!returnFocusRef) return;
            event.preventDefault();
            returnFocusRef.current?.focus();
          }}
          onEscapeKeyDown={onEscapeKeyDown}
          {...keep}
          {...(subtitle ? {} : { "aria-describedby": undefined })}>
          {!wide && <div aria-hidden className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-border-strong" />}
          {/* Stacked, a tall header scrolls with the rest. Not the panel itself: vaul paints its `::after` over what overflows it. */}
          {stacked ? <div className="min-h-0 overflow-y-auto">{inner}</div> : inner}
        </T.Content>
      </T.Portal>
    </T.Root>
  );
}

export type { SheetProps };
