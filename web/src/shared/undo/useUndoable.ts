import { useCallback, useContext, useMemo, useRef } from "react";
import type { MessageKey } from "../i18n";
import { useToast } from "../ui/useToast";
import { UNDO_TOAST_MS } from "./undoToast";
import { UndoContext, type HeldWrite, type Undo, type UndoableWrite } from "./undoContext";

function useUndo(): Undo {
  const value = useContext(UndoContext);
  if (!value) throw new Error("useUndoable must be used inside <UndoProvider>");
  return value;
}

/** A change undone by writing the old value back (settings, Preferences, a Completion's time). */
export interface UndoableChange {
  /** Names the control: while its request is in flight, a repeat is ignored, or with `latestWins` waits for it. */
  key: string;
  /**
   * A repeat while in flight is applied at once and sent after it, replacing one already waiting: one Toast for the
   * run, whose Desfazer goes back to the value before it. Needs an `apply` that sets the value and a `revert` that
   * can undo a run.
   */
  latestWins?: boolean;
  titleKey: MessageKey;
  titleParams?: Record<string, string | number>;
  /** Said when either write fails, unless a `latestWins` change waits behind it and is sent next. */
  failedKey: MessageKey;
  /** True when the screen already shows why the send failed (a field error), so no Toast repeats it. Read after the send. */
  failedQuietly?: boolean;
  /** Shows the new value at once. */
  apply(): void;
  /** Shows the old value again. */
  revert(): void;
  send(): Promise<{ kind: string }>;
  /** Writes the old value back. */
  sendRevert(): Promise<{ kind: string }>;
}

/** The data with every pending write of `scope` applied, in the order they started. */
export function useUndoOverlay<T>(scope: string, data: T): T {
  const { pending } = useUndo();
  // shortcut: `apply` is typed unknown -> unknown because the provider is generic; the scope says which data it is for.
  return pending.filter((write) => write.scope === scope).reduce((acc, write) => write.apply(acc) as T, data);
}

async function settle(write: () => Promise<{ kind: string }>): Promise<boolean> {
  try {
    return (await write()).kind === "ok";
  } catch {
    return false;
  }
}

/**
 * The two undoable kinds (ADR 0029). `undoable` shows the write as done and holds the request until its toast
 * closes (after 3s, except a Chore delete), another undoable starts, the Resident leaves the tab, hides the page, or its `sendBy` comes.
 * `undoableChange` sends at once, and Desfazer sends the old value until its toast closes (after 3s) or the Resident leaves the screen.
 */
export function useUndoable() {
  const { start, change: startChange } = useUndo();
  const toast = useToast();
  const inFlight = useRef(new Set<string>());

  // Per `latestWins` key, the change waiting for the request in flight (`last`), and the first that waited: its
  // `revert` is the value they were drawn over, while `last`'s may be one that was never sent.
  // shortcut: closing the page while a change waits loses it, for at most the length of one request.
  const waiting = useRef(new Map<string, { first: UndoableChange; last: UndoableChange }>());

  const undoableChange = useCallback(
    async (first: UndoableChange) => {
      const { key } = first;
      let showSaved: ReturnType<typeof startChange>;
      const fail = (change: UndoableChange) => toast.show({ messageKey: change.failedKey, tone: "error" });
      const takeWaiting = () => {
        const next = waiting.current.get(key);
        waiting.current.delete(key);
        return next;
      };
      /** Sends `change`, then what waited behind it. `origin` holds the value before the run: what Desfazer goes back to. */
      const run = async (change: UndoableChange, origin: UndoableChange): Promise<void> => {
        try {
          let last = change;
          // Shows what the server holds.
          let showAccepted = origin.revert;
          let ok: boolean;
          for (;;) {
            ok = await settle(last.send);
            if (ok) showAccepted = last.apply;
            const next = takeWaiting();
            if (!next) break;
            last = next.last;
          }
          if (!ok) {
            showAccepted();
            return last.failedQuietly ? undefined : void fail(last);
          }
          showSaved({
            messageKey: last.titleKey,
            params: last.titleParams,
            tone: "success",
            duration: UNDO_TOAST_MS,
            action: { labelKey: "undo.action", altTextKey: "undo.altText", onClick: () => void undo(origin) },
          });
        } finally {
          inFlight.current.delete(key);
        }
      };
      const undo = async (origin: UndoableChange) => {
        if (inFlight.current.has(key)) return;
        inFlight.current.add(key);
        const ok = await settle(origin.sendRevert);
        const next = takeWaiting();
        // A tap made meanwhile is already on screen. A failed write back leaves the server at the value it was drawn over.
        if (next) return run(next.last, ok ? origin : next.first);
        inFlight.current.delete(key);
        if (ok) origin.revert();
        else fail(origin);
      };

      if (inFlight.current.has(key)) {
        if (!first.latestWins) return;
        first.apply();
        waiting.current.set(key, { first: waiting.current.get(key)?.first ?? first, last: first });
        return;
      }
      inFlight.current.add(key);
      // It takes the one toast, so a held write is sent first.
      showSaved = startChange();
      first.apply();
      await run(first, first);
    },
    [startChange, toast],
  );

  return useMemo(() => ({ undoable: (write: UndoableWrite) => start(write), undoableChange }), [start, undoableChange]);
}

/** Sends the held write now; resolves when it has ended. Outside an `UndoProvider` there is nothing to send. */
export function useUndoFlush(): () => Promise<void> | undefined {
  return useContext(UndoContext)?.flush ?? (() => undefined);
}

/** The held write and a way to undo it from a row, for a screen that shows Desfazer beside the thing it holds. Outside a provider nothing is held. */
export function useHeldWrite(): { held: Pick<HeldWrite, "id" | "key"> | null; undo(id: number): void } {
  const value = useContext(UndoContext);
  return { held: value?.held ?? null, undo: value?.undo ?? (() => undefined) };
}
