import { ChevronLeft } from "lucide-react";
import { Link } from "react-router";

/**
 * The way back up one level (the design's `hm-back` in an `hm-bar`): 48px tall, a chevron and the name of where it
 * goes. `focusId` is the id of the element on that screen that opened this one; the screen puts focus there when it
 * arrives (see `useFocusFromState`).
 */
export function BackLink({ to, label, focusId }: { to: string; label: string; focusId?: string }) {
  return (
    <div className="pt-2">
      <Link
        to={to}
        state={focusId === undefined ? undefined : { focusId }}
        className="body -ms-1 inline-flex h-12 items-center gap-1 pe-2 font-medium text-text-muted outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        <ChevronLeft aria-hidden="true" size={20} className="shrink-0" />
        {label}
      </Link>
    </div>
  );
}
