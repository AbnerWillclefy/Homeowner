/**
 * The Homeowner brand mark (the design's `hm-mark`): a house drawn in one line with a check as its door, 24px, then
 * the lowercase wordmark at 18/24, weight 700. It is never the `h1` on Today, whose hidden `h1` is "Hoje"; it is the `h1` only on the signed-out frame (`PageFrame`).
 * `collapse` hides the word below 340px, where Today's tools leave it no room; the house stays. The drawing is decoration (`aria-hidden`), so the accessible name is the visible text, "homeowner", and
 * an `aria-label` is never added. The house takes the text colour; the check takes the `brand` token, so both follow
 * the theme by token swap. In forced-colors mode both use the system text colour, so the logo never vanishes. The
 * wordmark is a brand name and is not translated. The artboards' brand square is a stand-in: the real drawing stays.
 */
export function Logo({ collapse }: { collapse?: boolean }) {
  return (
    // The wordmark never breaks inside the word; where even it does not fit (the largest text on a narrow phone)
    // the drawing and the word wrap onto two lines instead.
    <span className="inline-flex max-w-full flex-wrap items-center gap-x-2 text-lg leading-6 font-bold tracking-tight text-text">
      <svg
        aria-hidden="true"
        viewBox="0 0 32 32"
        width="24"
        height="24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="size-6 shrink-0"
      >
        <path d="M4 15 L16 4 L28 15 M7.5 12.5 V27 H24.5 V12.5" />
        <path d="M12 19.5 L15 22.5 L20.5 16" className="text-brand forced-colors:text-[CanvasText]" />
      </svg>
      <span className={collapse ? "whitespace-nowrap max-[340px]:hidden" : "whitespace-nowrap"}>homeowner</span>
    </span>
  );
}
