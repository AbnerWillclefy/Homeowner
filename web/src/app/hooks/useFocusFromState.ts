import { useContext, useEffect, useRef } from "react";
import { useLocation } from "react-router";
import { VisitsContext } from "../../shared/navigation/GoUp";

/**
 * Puts focus on the element (or the first button or link inside it) a way up named (`focusId`: in the router state, or handed over by a step back, kept only while on this screen), once that element is in the page,
 * for a screen whose rows load after it mounts. The id is stable, so it works after the route remounted the screen.
 * Runs a frame late: the Shell moves focus to the heading when the path changes, and this must come after it.
 */
export function useFocusFromState() {
  const { pathname, state } = useLocation();
  const visits = useContext(VisitsContext);
  const done = useRef(false);
  useEffect(() => {
    const handed = visits?.handed?.path === pathname ? visits.handed.focusId : undefined;
    const focusId = handed ?? (state as { focusId?: unknown } | null)?.focusId;
    if (done.current || typeof focusId !== "string") return;
    const opener = document.getElementById(focusId);
    if (!opener) return;
    // A wrapper around a Bedrock control that takes no id (a menu trigger, an empty state's action) names its first button.
    const target = opener.querySelector<HTMLElement>("button, a") ?? opener;
    done.current = true;
    requestAnimationFrame(() => target.focus());
  });
}
