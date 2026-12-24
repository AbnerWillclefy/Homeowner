// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { useNavigate } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { undoHarness } from "./testing";
import type { UndoableWrite } from "./undoContext";
import { UNDO_TOAST_MS } from "./undoToast";
import { useUndoable, type UndoableChange } from "./useUndoable";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** A change whose send is answered by hand, so a test can leave the screen before the answer. */
function change() {
  let answer!: (kind: string) => void;
  const sent = new Promise<{ kind: string }>((resolve) => (answer = (kind) => resolve({ kind })));
  const undoable: UndoableChange = {
    key: "theme",
    titleKey: "profile.saved",
    failedKey: "profile.saveFailed",
    apply: () => {},
    revert: () => {},
    send: () => sent,
    sendRevert: async () => ({ kind: "ok" }),
  };
  return { undoable, answer: (kind: string) => act(async () => answer(kind)) };
}

describe("a sent change's Toast", () => {
  let root: Root;
  let harness: ReturnType<typeof undoHarness>;
  let start!: (change: UndoableChange) => Promise<void>;
  let hold!: (write: UndoableWrite) => void;
  let navigate!: ReturnType<typeof useNavigate>;
  const Probe = () => {
    const undoable = useUndoable();
    start = undoable.undoableChange;
    hold = undoable.undoable;
    navigate = useNavigate();
    return null;
  };
  const go = (path: string) => act(async () => navigate(path));

  beforeEach(async () => {
    harness = undoHarness();
    root = createRoot(document.createElement("div"));
    await act(async () => root.render(harness.wrap(createElement(Probe))));
  });
  afterEach(() => act(() => root.unmount()));

  it("is dismissed when the Resident moves to another screen, and not before", async () => {
    const { undoable, answer } = change();
    void start(undoable);
    await answer("ok");
    expect(harness.toasts).toHaveLength(1);
    await go("/?tab=1");
    expect(harness.toasts[0]!.dismissed).toBe(false);
    await go("/me");
    expect(harness.toasts[0]!.dismissed).toBe(true);
  });

  it("is not shown when the answer comes after the Resident moved on", async () => {
    const { undoable, answer } = change();
    void start(undoable);
    await go("/me");
    await answer("ok");
    expect(harness.toasts).toHaveLength(0);
  });

  it("still says a failure that comes after the Resident moved on", async () => {
    const { undoable, answer } = change();
    void start(undoable);
    await go("/me");
    await answer("error");
    expect(harness.toasts.map((toast) => toast.request)).toEqual([{ messageKey: "profile.saveFailed", tone: "error" }]);
  });

  const held = (extra: Partial<UndoableWrite> = {}): UndoableWrite => ({
    scope: "dayplan",
    titleKey: "profile.saved",
    apply: (data) => data,
    send: async () => ({ kind: "ok" }),
    failedKey: "profile.saveFailed",
    ...extra,
  });

  it("asks a held write's Toast to close after the undo time", async () => {
    await act(async () => hold(held()));
    expect(harness.toasts).toHaveLength(1);
    expect(harness.toasts[0]!.request.duration).toBe(UNDO_TOAST_MS);
  });

  it("asks an untimed write's Toast for no time limit", async () => {
    await act(async () => hold(held({ untimed: true })));
    expect(harness.toasts).toHaveLength(1);
    expect(harness.toasts[0]!.request.duration).toBeUndefined();
  });

  it("asks a saved change's Toast to close after the undo time", async () => {
    const { undoable, answer } = change();
    void start(undoable);
    await answer("ok");
    expect(harness.toasts).toHaveLength(1);
    expect(harness.toasts[0]!.request.duration).toBe(UNDO_TOAST_MS);
  });
});
