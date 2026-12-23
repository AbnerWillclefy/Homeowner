// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../../../shared/i18n";
import type { HistoryEntry } from "../api/api";
import { toLocalInput } from "../logic/completionTimeBounds";
import { EditCompletionSheet } from "./EditCompletionSheet";

const undoableChange = vi.fn();
vi.mock("../../../app/components/ShellContext", () => ({
  useShell: () => ({ residents: { state: { kind: "ready", residents: [] }, reload: () => {} } }),
}));
vi.mock("../../../shared/undo/useUndoable", () => ({ useUndoable: () => ({ undoableChange }) }));
vi.mock("../hooks/useCorrectCompletion", () => ({ useCorrectCompletion: () => ({ correct: vi.fn() }) }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ENTRY = { id: "c1", choreName: "Wash the dishes", completedAt: "2030-01-15T11:00:00Z", residents: [] } as unknown as HistoryEntry;
// The picker's value is in the device's zone, whatever it is here.
const at = (utc: string) => new Date(`2030-01-15T${utc}Z`);

let root: Root;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(at("13:00:00"));
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  undoableChange.mockReset();
  const container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  act(() =>
    root.render(
      createElement(
        I18nProvider,
        null,
        createElement(EditCompletionSheet, {
          entry: ENTRY,
          people: 1,
          today: "2030-01-15",
          timeZone: "America/Sao_Paulo",
          open: true,
          onOpenChange: () => {},
          returnFocusRef: { current: null },
        }),
      ),
    ),
  );
});
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const input = () => document.querySelector<HTMLInputElement>('input[type="datetime-local"]')!;
function pick(time: Date) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input(), toLocalInput(time));
    input().dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const save = () => act(() => document.querySelector("form")!.requestSubmit());

describe("EditCompletionSheet, open for a while", () => {
  it("lets the picker reach a minute that passed after it opened", () => {
    vi.setSystemTime(at("13:05:00"));
    pick(at("13:03:00"));
    expect(input().max).toBe(toLocalInput(at("13:05:00")));
  });

  it("saves a time that was still ahead when it was picked and has passed by Save", () => {
    pick(at("13:03:00"));
    vi.setSystemTime(at("13:05:00"));
    save();
    expect(document.body.textContent).not.toContain("has not come yet");
    expect(undoableChange).toHaveBeenCalledOnce();
  });

  it("still refuses a time ahead of now", () => {
    vi.setSystemTime(at("13:05:00"));
    pick(at("13:06:00"));
    save();
    expect(document.body.textContent).toContain("has not come yet");
    expect(undoableChange).not.toHaveBeenCalled();
  });
});
