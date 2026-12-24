import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocation } from "react-router";
import type { ToastRequest } from "../ui/toastQueue";
import { useToast } from "../ui/useToast";
import { idle, pendingWrite, type PendingEffect, type PendingEvent, type PendingState, type SendResult } from "./pendingWrite";
import { UNDO_TOAST_MS } from "./undoToast";
import { UndoContext, type HeldWrite, type Undo, type UndoableWrite } from "./undoContext";

/**
 * Holds one undoable write at a time (ADR 0029). Mount once per session, inside the router (a tab change sends
 * the write and closes a change's Desfazer) and the toast provider (Desfazer is a toast). All the rules live in the pure `pendingWrite`; this
 * runs its effects: sends, error toasts, and the triggers (navigation, page hidden, sign-out, the write's `sendBy`, its toast's 3s timer).
 */
export function UndoProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const { pathname } = useLocation();
  const [state, setState] = useState<PendingState<HeldWrite>>(idle);
  const stateRef = useRef(state);
  const nextId = useRef(1);
  const sends = useRef(new Set<Promise<void>>());
  // Write id -> its Desfazer toast, which goes away once the write is sent for any reason.
  const toastOf = useRef(new Map<number, number>());

  const dispatch = useCallback(
    function dispatch(event: PendingEvent<HeldWrite>) {
      const next = pendingWrite(stateRef.current, event);
      stateRef.current = next.state;
      setState(next.state);
      for (const effect of next.effects) run(effect);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run reads only refs, dispatch and the stable toast
    [],
  );

  function run(effect: PendingEffect<HeldWrite>) {
    const { action } = effect;
    if (effect.type === "report") {
      toast.show({ messageKey: effect.result.messageKey, tone: "error" });
      if (effect.result.kind === "conflict") action.refresh?.();
      return;
    }
    const toastId = toastOf.current.get(action.id);
    if (toastId !== undefined) toast.dismiss(toastId);
    toastOf.current.delete(action.id);
    const promise = action
      .send({ keepalive: effect.keepalive })
      .catch((): SendResult => ({ kind: "failed", messageKey: action.failedKey }))
      .then((result) => {
        if (result.kind === "ok") dispatch({ type: "sent", id: action.id });
        else dispatch({ type: "failed", id: action.id, result });
      })
      .finally(() => sends.current.delete(promise));
    sends.current.add(promise);
  }

  const start = useCallback(
    (write: UndoableWrite) => {
      const id = nextId.current++;
      dispatch({ type: "start", action: { ...write, id } });
      const toastId = toast.show({
        messageKey: write.titleKey,
        params: write.titleParams,
        tone: "success",
        duration: write.untimed ? undefined : UNDO_TOAST_MS,
        // Radix calls the action's onClick and then onOpenChange(false): the close that follows an undo is a no-op.
        action: { labelKey: "undo.action", altTextKey: "undo.altText", onClick: () => dispatch({ type: "undo", id }) },
        onClose: () => dispatch({ type: "close", id }),
      });
      toastOf.current.set(id, toastId);
    },
    [dispatch, toast],
  );

  const flush = useCallback(() => {
    dispatch({ type: "signOut" });
    return sends.current.size > 0 ? Promise.allSettled([...sends.current]).then(() => undefined) : undefined;
  }, [dispatch]);

  const undo = useCallback(
    (id: number) => {
      dispatch({ type: "undo", id });
      const toastId = toastOf.current.get(id);
      if (toastId !== undefined) toast.dismiss(toastId);
      toastOf.current.delete(id);
    },
    [dispatch, toast],
  );

  // A tab is a route; a Sheet on the same route does not change the path.
  const lastPath = useRef(pathname);
  const changeToast = useRef<number | null>(null);
  useEffect(() => {
    if (lastPath.current === pathname) return;
    lastPath.current = pathname;
    dispatch({ type: "navigate" });
    if (changeToast.current !== null) toast.dismiss(changeToast.current);
    changeToast.current = null;
  }, [pathname, dispatch, toast]);

  const change = useCallback(() => {
    dispatch({ type: "another" });
    const madeOn = lastPath.current;
    return (saved: ToastRequest) => {
      if (lastPath.current !== madeOn) return;
      // A write held while the send was in flight would lose its toast to this one, so it is sent first.
      dispatch({ type: "another" });
      changeToast.current = toast.show(saved);
    };
  }, [dispatch, toast]);

  const held = state.held;
  // The deadline, not the Resident closing the toast: `close` already means "send this one if it is still held".
  useEffect(() => {
    if (held?.sendBy === undefined) return;
    const timer = setTimeout(() => dispatch({ type: "close", id: held.id }), Math.max(0, held.sendBy - Date.now()));
    return () => clearTimeout(timer);
  }, [held, dispatch]);

  // iOS Safari does not always fire visibilitychange when it unloads a page, so pagehide too.
  useEffect(() => {
    const hide = () => dispatch({ type: "hidden" });
    const onVisibility = () => {
      if (document.visibilityState === "hidden") hide();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", hide);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", hide);
    };
  }, [dispatch]);

  const pending = useMemo(() => (state.held ? [...state.sending, state.held] : state.sending), [state]);
  const value = useMemo<Undo>(() => ({ pending, held, undo, start, flush, change }), [pending, held, undo, start, flush, change]);
  return <UndoContext.Provider value={value}>{children}</UndoContext.Provider>;
}
