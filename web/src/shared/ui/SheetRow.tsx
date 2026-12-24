import { Row, Sheet } from "@homeowner/bedrock";
import { ChevronRight } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useI18n } from "../i18n";

/**
 * One row of a Bedrock `List` that opens a Sheet with `children`: the whole row is the button, with a chevron.
 * The Sheet's body and footer mount only while it is open. Focus goes back to the row when the Sheet closes.
 * Pass `open` and `onOpenChange` together when the Sheet's own content must close it (a Save), and `dismissible={false}`
 * while a write is in flight.
 */
export function SheetRow({
  icon,
  title,
  caption,
  subtitle,
  size,
  footer,
  open: controlled,
  onOpenChange,
  dismissible,
  children,
}: {
  icon: ReactNode;
  title: string;
  /** The row's second line: the current value. Also read as part of the row's name. */
  caption?: string;
  /** The Sheet's line under its title. */
  subtitle?: string;
  /** `full` for a Sheet that fills the phone (a long list). Default is the content's height. */
  size?: "auto" | "full";
  /** The Sheet's pinned bottom button. */
  footer?: ReactNode;
  /** Controlled open state. Omit it and the row keeps its own. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** False while a write is in flight: the Sheet cannot be closed. */
  dismissible?: boolean;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const [own, setOwn] = useState(false);
  const open = controlled ?? own;
  const setOpen = (next: boolean) => {
    setOwn(next);
    onOpenChange?.(next);
  };
  // However it closed (✕, Escape, or the parent's Save), focus goes back to the row once the Sheet has left.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !open) requestAnimationFrame(() => opener.current?.focus());
    wasOpen.current = open;
  }, [open]);
  const opener = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Row
        asChild
        className="my-0"
        leading={icon}
        title={title}
        caption={caption}
        trailing={<ChevronRight size={20} aria-hidden="true" className="text-text-muted" />}
      >
        <button ref={opener} type="button" aria-haspopup="dialog" onClick={() => setOpen(true)} />
      </Row>
      <Sheet
        open={open}
        onOpenChange={setOpen}
        title={title}
        subtitle={subtitle}
        size={size}
        dismissible={dismissible}
        footer={open ? footer : undefined}
        closeLabel={t("me.sheet.close")}
      >
        {open && children}
      </Sheet>
    </>
  );
}
