// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { renderWithQueryClient, type Rendered } from "../../../shared/query/testing";

const undoableChange = vi.fn<() => Promise<void>>();
vi.mock("../../../shared/undo/useUndoable", () => ({ useUndoable: () => ({ undoableChange }) }));

const { useHomeSettingsForm } = await import("./useHomeSettingsForm");

const HOME = { id: "h1", name: "Nosso lar", timezone: "America/Sao_Paulo", allocationTime: "07:00" };
let form: ReturnType<typeof useHomeSettingsForm>;
function Probe() {
  form = useHomeSettingsForm(HOME, () => {});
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
