import { ChevronLeft } from "lucide-react";

/**
 * The way back on a signed-out screen (the design's `hm-back`): 48px tall, a chevron and the name of where it goes.
 * A button, not a link: the screens go back through the router with the state that carries `from` and the e-mail.
 * The negative top margin centres the 48px row at the artboard's 32px under the layout's `pt-4`; the negative bottom margin leaves 16px to the heading in a column that spaces its blocks by 24.
 */
export function BackRow({ label, onClick }: { label: string; onClick(): void }) {
  return (
    <div className="-mt-2 -mb-2">
      <button
        type="button"
        onClick={onClick}
        className="body -ms-1 inline-flex h-12 cursor-pointer items-center gap-1 border-0 bg-transparent pe-2 font-medium text-text outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        <ChevronLeft aria-hidden="true" size={20} className="shrink-0" />
        {label}
      </button>
    </div>
  );
}
