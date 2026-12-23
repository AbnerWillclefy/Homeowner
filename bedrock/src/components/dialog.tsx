import type { LucideIcon } from "lucide-react";
import { AlertDialog } from "radix-ui";
import type { ReactNode, RefObject } from "react";
import { Button } from "./button";

type DialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Focus returns to it on close. */
  trigger?: ReactNode;
  /** For a Dialog opened without `trigger`: focus returns to this element on close. */
  returnFocusRef?: RefObject<HTMLElement | null>;
  /** Drawn in a danger tile above the title. */
  icon?: LucideIcon;
  title: string;
  /** Text, or text with a list: it sits inside the dialog's description, which screen readers read on open. */
  description: ReactNode;
  cancelLabel: string;
  confirmLabel: string;
  onConfirm: () => void;
  /**
   * Passing it (true or false) hands closing to the caller: confirm no longer closes the Dialog, so a failure can show
   * inside it. While true the confirm button shows its spinner and ignores presses, Cancel is disabled and Escape is ignored.
   * Left out, confirm closes the Dialog as before.
   */
  pending?: boolean;
  /** `inline` is side by side at the end; `stacked` is full width buttons, confirm first, then cancel. Default `inline`. */
  layout?: "inline" | "stacked";
  /** An extra body between the description and the actions. */
  children?: ReactNode;
};

/** A destructive confirmation: Escape cancels, an overlay click does not, Cancel has the first focus. */
export function Dialog({ open, onOpenChange, trigger, returnFocusRef, icon: Icon, title, description, cancelLabel, confirmLabel, onConfirm, pending, layout = "inline", children }: DialogProps) {
  const stacked = layout === "stacked";
  const callerCloses = pending !== undefined;
  const cancel = (
    <AlertDialog.Cancel asChild>
      <Button variant="secondary" size={stacked ? "lg" : undefined} className={stacked ? "w-full" : undefined} disabled={pending}>
        {cancelLabel}
      </Button>
    </AlertDialog.Cancel>
  );
  const confirm = (
    <AlertDialog.Action asChild>
      <Button
        variant="danger"
        size={stacked ? "lg" : undefined}
        className={stacked ? "w-full" : undefined}
        loading={pending}
        onClick={(event) => {
          if (callerCloses) event.preventDefault();
          onConfirm();
        }}
      >
        {confirmLabel}
      </Button>
    </AlertDialog.Action>
  );
  return (
    <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
      {trigger && <AlertDialog.Trigger asChild>{trigger}</AlertDialog.Trigger>}
      <AlertDialog.Portal>
        <AlertDialog.Overlay data-slot="scrim" className="fixed inset-0 z-(--z-overlay) bg-scrim motion-safe:data-[state=closed]:animate-out motion-safe:data-[state=closed]:fade-out-0 motion-safe:data-[state=open]:animate-in motion-safe:data-[state=open]:fade-in-0" />
        <AlertDialog.Content
          data-slot="dialog"
          onCloseAutoFocus={(event: Event) => {
            if (!returnFocusRef) return;
            event.preventDefault();
            returnFocusRef.current?.focus();
          }}
          onEscapeKeyDown={(event: KeyboardEvent) => {
            if (pending) event.preventDefault();
          }}
          className="fixed top-1/2 left-1/2 z-(--z-overlay) flex max-h-[90dvh] w-[min(440px,calc(100%-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto rounded-lg bg-surface-raised p-6 text-text shadow-(--shadow-overlay) motion-safe:data-[state=closed]:animate-out motion-safe:data-[state=closed]:fade-out-0 motion-safe:data-[state=closed]:zoom-out-95 motion-safe:data-[state=open]:animate-in motion-safe:data-[state=open]:fade-in-0 motion-safe:data-[state=open]:zoom-in-95"
        >
          {Icon && (
            <span data-slot="dialog-icon" aria-hidden className="inline-flex size-10 shrink-0 items-center justify-center rounded-md bg-danger-soft text-danger">
              <Icon className="size-5" />
            </span>
          )}
          <AlertDialog.Title className="section-title m-0">{title}</AlertDialog.Title>
          <AlertDialog.Description asChild>
            <div className="body flex flex-col gap-2 leading-5! text-text-muted">{description}</div>
          </AlertDialog.Description>
          {children}
          {stacked ? (
            <div className="flex flex-col gap-2">
              {confirm}
              {cancel}
            </div>
          ) : (
            <div className="flex justify-end gap-2">
              {cancel}
              {confirm}
            </div>
          )}
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}

export type { DialogProps };
