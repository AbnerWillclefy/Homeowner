// @vitest-environment jsdom
import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enUS } from "../../../shared/i18n/catalogs/en-US";
import { I18nContext, type I18n } from "../../../shared/i18n/context";
import { createTranslate, type Catalogs } from "../../../shared/i18n/translate";
import { renderWithQueryClient, type Rendered } from "../../../shared/query/testing";
import { undoHarness } from "../../../shared/undo/testing";
import type { Chore, ListChoresResult, SaveChoreResult } from "../api/api";
import { chore } from "../testing/fixtures";

const listChores = vi.fn<() => Promise<ListChoresResult>>();
const updateChore = vi.fn<() => Promise<SaveChoreResult>>();
const createChore = vi.fn<() => Promise<SaveChoreResult>>();
vi.mock("../api/api", async (original) => ({
  ...(await original<object>()),
  listChores: () => listChores(),
  updateChore: () => updateChore(),
  createChore: () => createChore(),
}));
vi.mock("../../profile/api/api", async (original) => ({
  ...(await original<object>()),
  getCategories: async () => ({ kind: "ok", ids: ["kitchen", "laundry"] }),
  getDemands: async () => ({ kind: "ok", ids: [] }),
}));
vi.mock("../../../app/components/ShellContext", () => ({
  useShell: () => ({ residents: { state: { kind: "ready", residents: [] }, reload: () => {}, byResidentId: () => undefined } }),
}));
vi.mock("../../../shared/ui/PageLoading", () => ({ useReportFirstLoad: () => false, useReportFetching: () => {}, PageFetchingSlot: () => null }));
const { ChoresSection } = await import("./ChoresSection");

const translate = createTranslate({ "en-US": enUS, "pt-BR": enUS } as Catalogs);
const i18n: I18n = { locale: "en-US", setLocale: () => {}, t: (key, params) => translate("en-US", key, params) };

let view: Rendered;
beforeEach(() => {
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.hasPointerCapture ??= () => false;
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  // The frame comes at once, the worst case for a focus that waits for the list to be drawn.
  vi.stubGlobal("requestAnimationFrame", (draw: FrameRequestCallback) => setTimeout(() => draw(0), 0));
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
});
afterEach(() => {
  view.unmount();
  vi.unstubAllGlobals();
});

const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 50))));
const named = (name: string | RegExp) =>
  [...document.querySelectorAll("button")].find((b) => {
    const own = b.textContent ?? "";
    return typeof name === "string" ? own === name : name.test(own);
  })!;
const press = async (name: string | RegExp) => {
  await act(async () => named(name).click());
  await settle();
};
const escape = async () => {
  await act(async () => void document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  await settle();
};
const close = () => press(enUS["chores.sheet.close"]);
const focused = () => document.activeElement as HTMLElement;

async function mount(chores: Chore[]) {
  listChores.mockReset().mockResolvedValue({ kind: "ok", chores });
  view = renderWithQueryClient(undoHarness().wrap(createElement(I18nContext.Provider, { value: i18n }, createElement(ChoresSection))));
  await settle();
}

const DISHES = chore("a", "Dishes");

describe("ChoresSection, focus after the Chore Sheet", () => {
  it.each([
    ["Escape", escape],
    ["the close button", close],
    ["Save", () => press(enUS["chores.form.submit.save"])],
  ])("returns to the row on %s", async (_, leave) => {
    updateChore.mockResolvedValue({ kind: "ok", chore: DISHES });
    await mount([chore("b", "Trash"), DISHES]);
    await press(/^Dishes/);
    await leave();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(focused()).toBe(named(/^Dishes/));
  });

  it("returns to the row where it went when the save moved it to another Category", async () => {
    updateChore.mockResolvedValue({ kind: "ok", chore: { ...DISHES, category: "laundry" } });
    await mount([DISHES]);
    await press(/^Dishes/);
    await press(enUS["chores.form.submit.save"]);
    expect(focused()).toBe(named(/^Dishes/));
  });

  it("goes to the heading for a row the search no longer shows", async () => {
    updateChore.mockResolvedValue({ kind: "ok", chore: { ...DISHES, name: "Plates" } });
    await mount([DISHES]);
    const search = document.querySelector<HTMLInputElement>('input[type="search"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(search, "Dish");
      search.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await press(/^Dishes/);
    // The mocked save renames it out of the search.
    await press(enUS["chores.form.submit.save"]);
    expect(focused().id).toBe("chores-heading");
  });

  it("returns to Create from scratch on a Home with no Chores", async () => {
    await mount([]);
    await press(enUS["chores.empty.scratch"]);
    await escape();
    expect(focused()).toBe(named(enUS["chores.empty.scratch"]));
  });

  it("goes to + when saving took the opening button away", async () => {
    createChore.mockResolvedValue({ kind: "ok", chore: DISHES });
    await mount([]);
    await press(enUS["chores.empty.scratch"]);
    await press(enUS["chores.form.submit.create"]);
    expect(focused()).toBe(named(enUS["chores.add"]));
  });
});
