// @vitest-environment jsdom
import { act, createElement, type ComponentProps } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ShellContext } from "../../../app/components/ShellContext";
import { mountWithI18n } from "../../../shared/ui/testing";
import type { CorrectionBody, HistoryEntry } from "../api/api";
import { toLocalInput } from "../logic/completionTimeBounds";

const correct = vi.fn(async (_change: { id: string; body: CorrectionBody }) => ({ kind: "ok" as const }));
vi.mock("../hooks/useCorrectCompletion", () => ({ useCorrectCompletion: () => ({ correct }) }));
vi.mock("../../../shared/undo/useUndoable", () => ({ useUndoable: () => ({ undoableChange: (change: { send(): unknown }) => change.send() }) }));
const { EditCompletionSheet } = await import("./EditCompletionSheet");

const STORED = "2030-01-15T12:15:42Z";
const entry = {
  id: "a1",
  choreId: "c1",
  choreName: "Dishes",
  category: "kitchen",
  completedAt: STORED,
  completedOn: "2030-01-15",
  residents: [{ id: "ana", name: "Ana" }],
  editable: true,
} as HistoryEntry;
const residents = [
  { id: "ana", you: true, name: "Ana", initials: "AN", avatarTone: "kitchen", photoUrl: null },
  { id: "bia", you: false, name: "Bia", initials: "BI", avatarTone: "pets", photoUrl: null },
];
const shell = { residents: { state: { kind: "ready", residents }, reload: () => {} } } as unknown as NonNullable<ComponentProps<typeof ShellContext.Provider>["value"]>;

describe("EditCompletionSheet", () => {
  const { render } = mountWithI18n();
  const input = () => document.querySelector<HTMLInputElement>('input[type="datetime-local"]')!;
  const type = (value: string) =>
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input(), value);
      input().dispatchEvent(new Event("input", { bubbles: true }));
    });
  const save = () => act(async () => document.querySelector("form")!.requestSubmit());
  const pickBia = () => act(() => document.querySelectorAll<HTMLInputElement>('input[type="radio"]')[1]!.click());

  beforeEach(() => {
    vi.setSystemTime("2030-01-15T15:00:00Z");
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    correct.mockClear();
    render(
      createElement(
        ShellContext.Provider,
        { value: shell },
        createElement(EditCompletionSheet, { entry, people: 1, today: "2030-01-15", timeZone: "UTC", open: true, onOpenChange: () => {}, returnFocusRef: { current: null } }),
      ),
    );
    return () => vi.unstubAllGlobals();
  });

  it("sends only who did it when the time was not touched", async () => {
    pickBia();
    await save();
    expect(correct.mock.calls).toEqual([[{ id: "a1", body: { residentIds: ["bia"] } }]]);
  });

  it("does not send a time that was changed and put back", async () => {
    const shown = input().value;
    type("2030-01-14T10:00");
    type(shown);
    pickBia();
    await save();
    expect(correct.mock.calls).toEqual([[{ id: "a1", body: { residentIds: ["bia"] } }]]);
  });

  it("sends a time that was changed", async () => {
    type("2030-01-14T10:00");
    await save();
    expect(correct.mock.calls).toEqual([[{ id: "a1", body: { completedAt: new Date("2030-01-14T10:00").toISOString() } }]]);
  });

  it("refuses a changed time that is not a time, and stays open", async () => {
    type("");
    await save();
    expect(correct).not.toHaveBeenCalled();
    expect(input().getAttribute("aria-invalid")).toBe("true");
  });

  // The Sheet opened at 15:00.
  const at = (utc: string) => new Date(`2030-01-15T${utc}:00Z`);

  it("lets the picker reach a minute that passed after it opened", () => {
    vi.setSystemTime(at("15:05"));
    type(toLocalInput(at("15:03")));
    expect(input().max).toBe(toLocalInput(at("15:05")));
  });

  it("sends a time that was still ahead when it was picked and has passed by Save", async () => {
    type(toLocalInput(at("15:03")));
    vi.setSystemTime(at("15:05"));
    await save();
    expect(correct.mock.calls).toEqual([[{ id: "a1", body: { completedAt: at("15:03").toISOString() } }]]);
  });

  it("still refuses a time ahead of now", async () => {
    vi.setSystemTime(at("15:05"));
    type(toLocalInput(at("15:06")));
    await save();
    expect(correct).not.toHaveBeenCalled();
    expect(input().getAttribute("aria-invalid")).toBe("true");
  });
});
