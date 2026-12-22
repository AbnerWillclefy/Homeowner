import { createContext, useContext, useLayoutEffect, useState, type ComponentProps, type MouseEvent, type ReactNode } from "react";
import { Link, useLocation, useNavigate, useNavigationType } from "react-router";
import { previousPath, visit, type Entries } from "./entries";

type Visits = {
  entries: Entries;
  /** A step back was asked for and the screen has not changed yet. */
  leaving: boolean;
  /** The focus a step back carries, which has no router state of its own (see `useFocusFromState`). */
  handed: { path: string; focusId: string } | null;
};

export const VisitsContext = createContext<Visits | null>(null);

/** Remembers the entries visited under it, so a way up can tell what the entry behind is. */
export function VisitedEntries({ children }: { children: ReactNode }) {
  const [visits] = useState<Visits>(() => ({ entries: { list: [], at: 0 }, leaving: false, handed: null }));
  const { key, pathname } = useLocation();
  const type = useNavigationType();
  // A layout effect, so the screen that just arrived reads an up-to-date list in its own effects.
  useLayoutEffect(() => {
    visits.entries = visit(visits.entries, { key, path: pathname }, type);
    visits.leaving = false;
    if (visits.handed?.path !== pathname) visits.handed = null;
  }, [visits, key, pathname, type]);
  return <VisitsContext value={visits}>{children}</VisitsContext>;
}

/**
 * The way up to `to` without pushing history, so the device's Back never reopens the screen just left: a step back
 * when the entry behind is `to`, else a replace (a screen opened by its address, or from somewhere else).
 * `focusId` is the element on `to` that gets focus.
 */
export function useGoUp() {
  const visits = useContext(VisitsContext);
  const navigate = useNavigate();
  return (to: string, focusId?: string) => {
    if (visits?.leaving) return;
    if (visits && previousPath(visits.entries) === to) {
      visits.leaving = true;
      visits.handed = focusId === undefined ? null : { path: to, focusId };
      void navigate(-1);
    } else {
      void navigate(to, { replace: true, state: focusId === undefined ? undefined : { focusId } });
    }
  };
}

type UpLinkProps = Omit<ComponentProps<typeof Link>, "to" | "state"> & { to: string; focusId?: string };

/** A link that goes up (`useGoUp`). It keeps its `href`, so a modified click still opens a tab. */
export function UpLink({ to, focusId, onClick, ...props }: UpLinkProps) {
  const goUp = useGoUp();
  function click(event: MouseEvent<HTMLAnchorElement>) {
    onClick?.(event);
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    goUp(to, focusId);
  }
  return <Link {...props} to={to} onClick={click} />;
}
