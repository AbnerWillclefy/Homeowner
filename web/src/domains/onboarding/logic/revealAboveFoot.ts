/** Room above the sticky foot, which fades what is just over it. The body's bottom padding: all a last field can get. */
const GAP_PX = 16;

/**
 * Scrolls the first refusal inside `container` above the sticky foot. The browser does not: a message under the
 * foot is inside the viewport as far as it knows, so a refused field would turn red with no reason on screen (#1432).
 */
export function revealAboveFoot(container: HTMLElement | null): void {
  const message = container?.querySelector('[role="alert"]');
  const foot = document.querySelector('[data-slot="onboarding-foot"]');
  if (!message || !foot) return;
  const hidden = message.getBoundingClientRect().bottom - (foot.getBoundingClientRect().top - GAP_PX);
  if (hidden > 0) window.scrollBy(0, hidden);
}
