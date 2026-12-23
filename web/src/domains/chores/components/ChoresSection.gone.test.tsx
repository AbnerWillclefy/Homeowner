// @vitest-environment jsdom
import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enUS } from "../../../shared/i18n/catalogs/en-US";
import { I18nContext, type I18n } from "../../../shared/i18n/context";
import { createTranslate, type Catalogs } from "../../../shared/i18n/translate";
import { renderWithQueryClient, type Rendered } from "../../../shared/query/testing";
import { undoHarness } from "../../../shared/undo/testing";
import type { ListChoresResult, SaveChoreResult } from "../api/api";
import { chore } from "../testing/fixtures";

const listChores = vi.fn<() => Promise<ListChoresResult>>();
const updateChore = vi.fn<() => Promise<SaveChoreResult>>();
vi.mock("../api/api", async (original) => ({ ...(await original<object>()), listChores: () => listChores(), updateChore: () => updateChore() }));
vi.mock("../../profile/api/api", async (original) => ({
  ...(await original<object>()),
  getCategories: async () => ({ kind: "ok", ids: ["kitchen"] }),
  getDemands: async () => ({ kind: "ok", ids: [] }),
}));
vi.mock("../../../app/components/ShellContext", () => ({ useShell: () => ({ residents: { state: { kind: "ready", residents: [] }, reload: () => {} } }) }));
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
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
});
afterEach(() => {
  view.unmount();
  vi.unstubAllGlobals();
});

const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 30))));
const button = (name: string | RegExp) =>
  [...document.querySelectorAll("button")].find((b) => {
    const own = b.getAttribute("aria-label") ?? b.textContent ?? "";
    return typeof name === "string" ? own === name : name.test(own);
  });
const press = async (name: string | RegExp) => {
  await act(async () => button(name)!.click());
  await settle();
};

describe("ChoresSection, a Chore another Resident deleted", () => {
  it("reads the list again once the Sheet that said so is closed, and lands on the heading", async () => {
    listChores.mockResolvedValueOnce({ kind: "ok", chores: [chore("a", "Dishes"), chore("b", "Trash")] }).mockResolvedValue({ kind: "ok", chores: [chore("b", "Trash")] });
    updateChore.mockResolvedValue({ kind: "none" });
    view = renderWithQueryClient(undoHarness().wrap(createElement(I18nContext.Provider, { value: i18n }, createElement(ChoresSection))));
    await settle();

    await press(/^Dishes/);
    await press(enUS["chores.form.submit.save"]);
    // The message stays readable: nothing is read while the Sheet is open.
    expect(document.querySelector('[role="dialog"]')!.textContent).toContain(enUS["chores.form.save.gone"]);
    expect(listChores).toHaveBeenCalledTimes(1);

    await press(enUS["chores.sheet.close"]);
    expect(listChores).toHaveBeenCalledTimes(2);
    expect(button(/^Dishes/)).toBeUndefined();
    expect(button(/^Trash/)).toBeDefined();
    expect(document.activeElement?.id).toBe("chores-heading");
  });

  it("does not read again when the Sheet closes after any other failure", async () => {
    listChores.mockReset().mockResolvedValue({ kind: "ok", chores: [chore("a", "Dishes")] });
    updateChore.mockResolvedValue({ kind: "error" });
    view = renderWithQueryClient(undoHarness().wrap(createElement(I18nContext.Provider, { value: i18n }, createElement(ChoresSection))));
    await settle();

    await press(/^Dishes/);
    await press(enUS["chores.form.submit.save"]);
    await press(enUS["chores.sheet.close"]);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(listChores).toHaveBeenCalledTimes(1);
    expect(button(/^Dishes/)).toBeDefined();
  });
});
