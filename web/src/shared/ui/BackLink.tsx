import { ChevronLeft } from "lucide-react";
import { Link } from "react-router";

const CLASS =
  "body -ms-1 inline-flex h-12 items-center gap-1 pe-2 font-medium text-text-muted outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

type Props = { label: string } & (
  /** `focusId` is the id of the element on that screen that opened this one; the screen puts focus there when it arrives (see `useFocusFromState`). */
  | { to: string; focusId?: string; onBack?: never }
  /** A step back within the page: a button with the same look. */
  | { onBack(): void; to?: never; focusId?: never }
);

/** The way back up one level (the design's `hm-back` in an `hm-bar`): 48px tall, a chevron and the name of where it goes. */
export function BackLink({ label, ...target }: Props) {
  const content = (
    <>
      <ChevronLeft aria-hidden="true" size={20} className="shrink-0" />
      {label}
    </>
  );
  return (
    <div className="pt-2">
      {target.to === undefined ? (
        <button type="button" className={CLASS} onClick={target.onBack}>
          {content}
        </button>
      ) : (
        <Link to={target.to} state={target.focusId === undefined ? undefined : { focusId: target.focusId }} className={CLASS}>
          {content}
        </Link>
      )}
    </div>
  );
}
