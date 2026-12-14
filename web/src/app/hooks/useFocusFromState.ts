import { useEffect, useRef } from "react";
import { useLocation } from "react-router";

/**
 * Puts focus on the element (or the first button or link inside it) a `BackLink` named in the router state (`focusId`), once that element is in the page,
 * for a screen whose rows load after it mounts. The id is stable, so it works after the route remounted the screen.
 * Runs a frame late: the Shell moves focus to the heading when the path changes, and this must come after it.
 */
export function useFocusFromState() {
  const focusId = (useLocation().state as { focusId?: unknown } | null)?.focusId;
  const done = useRef(false);
  useEffect(() => {
    if (done.current || typeof focusId !== "string") return;
    const opener = document.getElementById(focusId);
    if (!opener) return;
    // A wrapper around a Bedrock control that takes no id (a menu trigger, an empty state's action) names its first button.
    const target = opener.querySelector<HTMLElement>("button, a") ?? opener;
    done.current = true;
    requestAnimationFrame(() => target.focus());
  });
}
