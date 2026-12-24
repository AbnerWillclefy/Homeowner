import { CircleAlert, CircleCheck, X } from "lucide-react";
import { Toast as ToastPrimitive } from "radix-ui";
import { createContext, useCallback, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "../lib/cn";
import { Button } from "./button";

type ToastProviderProps = {
  /** Required: names the notifications region for screen readers (Radix defaults to English). */
  label: string;
  /** Lets an app lift the viewport above its BottomBar. */
  viewportClassName?: string;
  children: ReactNode;
};

/** How an open `Sheet` takes the toasts in: call with an element inside its panel, and call what it returns to let go. */
export const ToastHostContext = createContext<((host: HTMLElement) => () => void) | null>(null);

/**
 * Wrap the app once; renders the viewport the toasts appear in. While a `Sheet` below it is open, the viewport is
 * drawn inside that Sheet: a modal panel hides everything outside it from the keyboard and screen readers.
 */
export function ToastProvider({ label, viewportClassName, children }: ToastProviderProps) {
  // One per open Sheet; the last one opened is on top.
  const [hosts, setHosts] = useState<HTMLElement[]>([]);
  const addHost = useCallback((host: HTMLElement) => {
    setHosts((all) => [...all, host]);
    return () => setHosts((all) => all.filter((other) => other !== host));
  }, []);
  const host = hosts.at(-1);
  const viewport = (
    <ToastPrimitive.Viewport
      label={label}
      className={cn(
        "fixed bottom-[calc(var(--space-16)+env(safe-area-inset-bottom))] left-1/2 z-(--z-toast) flex w-[calc(100%-2rem)] max-w-[440px] -translate-x-1/2 flex-col gap-2 outline-none tablet:right-4 tablet:left-auto tablet:translate-x-0",
        viewportClassName,
        // A Sheet with a footer: in the flow above it, wherever the app's own class would have put it.
        "in-data-toast-dock:static in-data-toast-dock:w-auto in-data-toast-dock:max-w-none in-data-toast-dock:translate-x-0 in-data-toast-dock:px-4 in-data-toast-dock:not-empty:py-2 tablet:in-data-toast-dock:px-6",
      )}
    />
  );
  return (
    <ToastPrimitive.Provider label={label}>
      <ToastHostContext value={addHost}>{children}</ToastHostContext>
      {host ? createPortal(viewport, host) : viewport}
    </ToastPrimitive.Provider>
  );
}

type ToastProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The tone is carried by the icon and the title text as well as the colour. */
  tone: "neutral" | "positive" | "danger";
  title: string;
  description?: string;
  /** Required: the accessible name of the close button. */
  closeLabel: string;
  /** altText tells screen-reader users how to do the action without reaching the toast. */
  action?: { label: string; altText: string; onClick: () => void };
  /** Milliseconds before it closes by itself. Absent: 5s, or never with an action (WCAG 2.2.1). Passing one with an action is the app's call. */
  duration?: number;
};

const icons = {
  positive: <CircleCheck className="mt-1 size-5 shrink-0 text-positive" aria-hidden />,
  danger: <CircleAlert className="mt-1 size-5 shrink-0 text-danger" aria-hidden />,
  neutral: null,
};

export function Toast({ open, onOpenChange, tone, title, description, closeLabel, action, duration }: ToastProps) {
  return (
    <ToastPrimitive.Root
      data-slot="toast"
      open={open}
      onOpenChange={onOpenChange}
      // Danger interrupts the screen reader (assertive); the others wait their turn (polite).
      type={tone === "danger" ? "foreground" : "background"}
      // A toast with an action never times out by default: WCAG 2.2.1 Timing Adjustable, because a keyboard
      // or screen-reader Resident must be able to reach "Desfazer". An app that passes `duration` owns that
      // trade-off. Radix pauses the timer on hover, focus and window blur.
      duration={duration ?? (action ? Infinity : 5000)}
      className="br-toast flex min-h-control-lg flex-wrap items-start gap-2 rounded-md border border-border bg-surface-raised p-2 shadow-(--shadow-overlay) duration-(--duration-base) motion-safe:data-[state=closed]:animate-out motion-safe:data-[state=closed]:fade-out-0 motion-safe:data-[state=open]:animate-in motion-safe:data-[state=open]:fade-in-0 motion-safe:data-[state=open]:slide-in-from-bottom-2 motion-safe:data-[swipe=move]:translate-x-(--radix-toast-swipe-move-x)"
    >
      {icons[tone]}
      {/* min-w-36, not min-w-0: at the largest text size the buttons wrap under the words instead of squeezing them to nothing. */}
      <div className="flex min-w-36 flex-1 flex-col self-center">
        <ToastPrimitive.Title className="body-strong text-text">{title}</ToastPrimitive.Title>
        {description && <ToastPrimitive.Description className="body text-text-muted">{description}</ToastPrimitive.Description>}
      </div>
      {action && (
        <ToastPrimitive.Action asChild altText={action.altText}>
          <Button variant="ghost" size="sm" onClick={action.onClick}>
            {action.label}
          </Button>
        </ToastPrimitive.Action>
      )}
      <ToastPrimitive.Close asChild>
        <Button variant="ghost" size="sm" aria-label={closeLabel}>
          <X className="size-4" aria-hidden />
        </Button>
      </ToastPrimitive.Close>
    </ToastPrimitive.Root>
  );
}

export type { ToastProps, ToastProviderProps };
