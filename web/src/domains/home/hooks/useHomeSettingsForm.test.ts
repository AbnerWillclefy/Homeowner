// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import type { UndoableChange } from "../../../shared/undo/useUndoable";
import { renderWithQueryClient, type Rendered } from "../../../shared/query/testing";

const undoableChange = vi.fn<(change: UndoableChange) => Promise<void>>();
const updateHome = vi.fn(async () => ({ kind: "moved" }));
vi.mock("../api/api", () => ({ updateHome }));
vi.mock("../../../shared/undo/useUndoable", () => ({ useUndoable: () => ({ undoableChange }) }));

const { useHomeSettingsForm } = await import("./useHomeSettingsForm");

const HOME = { id: "h1", name: "Nosso lar", timezone: "America/Sao_Paulo", allocationTime: "07:00" };
let form: ReturnType<typeof useHomeSettingsForm>;
function Probe() {
  form = useHomeSettingsForm(HOME, () => {}, () => {});
  return null;
}

describe("the Home's name in Home settings", () => {
  let view: Rendered;
  afterEach(() => view.unmount());

  it.each([
    { what: "41 characters", name: "x".repeat(41), error: "too_long", sends: 0 },
    { what: "40 characters with spaces around them", name: `  ${"x".repeat(40)}  `, error: undefined, sends: 1 },
    { what: "40 emoji (80 UTF-16 units)", name: "🏠".repeat(40), error: undefined, sends: 1 },
  ])("checks $what as typed, before any request", async ({ name, error, sends }) => {
    undoableChange.mockReset();
    view = renderWithQueryClient(createElement(Probe));
    await act(async () => form.setField("name", name));
    expect(form.errors["name"]).toBe(error);
    expect(form.canSave).toBe(sends === 1);
    await act(async () => void form.save());
    expect(undoableChange).toHaveBeenCalledTimes(sends);
  });
});

describe("saving a Home that is no longer the caller's", () => {
  it("sends the Home on screen and closes the Sheet", async () => {
    undoableChange.mockReset().mockImplementation(async (change) => void (await change.send()));
    const view = renderWithQueryClient(createElement(Probe));
    await act(async () => form.setOpen(true));
    await act(async () => form.setField("name", "Casa"));
    await act(async () => void form.save());
    expect(updateHome).toHaveBeenCalledWith("h1", expect.objectContaining({ name: "Casa" }));
    expect(form.open).toBe(false);
    view.unmount();
  });
});
