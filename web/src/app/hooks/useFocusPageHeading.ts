import { useEffect } from "react";

/**
 * Puts focus on the screen's `h1` once `when` turns true, for a screen redrawn under a Dialog or Sheet whose opener
 * went with it. `when` comes from the state that draws the new heading, so the heading is in the page by then. The
 * focus goes a task later: the closing overlay's own return, queued in the same commit or before, finds no opener and
 * would drop focus on the body.
 */
export function useFocusPageHeading(when: boolean) {
  useEffect(() => {
    if (!when) return;
    const id = setTimeout(() => {
      const heading = document.querySelector("h1");
      heading?.setAttribute("tabindex", "-1");
      heading?.focus();
    });
    return () => clearTimeout(id);
  }, [when]);
}
