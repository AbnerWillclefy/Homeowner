// @vitest-environment jsdom
import { act, createElement, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ShellContext } from "../../../app/components/ShellContext";
import { enUS } from "../../../shared/i18n/catalogs/en-US";
import { I18nContext, type I18n } from "../../../shared/i18n/context";
import { createTranslate, type Catalogs } from "../../../shared/i18n/translate";
import type { ChoreWire, SaveChoreResult } from "../../chores/api/api";
import { chore } from "../../chores/testing/fixtures";
import type { Proposal, ProposeResult } from "../api/api";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// What Radix's checkbox and switch call; jsdom has none.
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const propose = vi.fn<(body: unknown) => Promise<ProposeResult>>();
const create = vi.fn<(wire: ChoreWire) => Promise<SaveChoreResult>>();
vi.mock("../api/api", async (original) => ({ ...(await original<object>()), proposeChores: (body: unknown) => propose(body) }));
vi.mock("../../chores/api/api", async (original) => ({ ...(await original<object>()), createChore: (wire: ChoreWire) => create(wire) }));
let homeChores: unknown[] = [];
vi.mock("../../chores/hooks/useChores", () => ({ useChores: () => ({ state: { kind: "ready", chores: homeChores }, upsert: vi.fn() }) }));
const { CatalogPage } = await import("./CatalogPage");

const translate = createTranslate({ "en-US": enUS, "pt-BR": enUS } as Catalogs);
const i18n: I18n = { locale: "en-US", setLocale: () => {}, t: (key, params) => translate("en-US", key, params) };

const FIELDS = { category: "kitchen", demands: [] as string[], baseEffort: 3, importance: "normal", people: 1, intervalDays: 7, allowedWeekdays: [] as number[], buildsUp: false };
const proposals = (...names: string[]): Proposal[] => names.map((name, i) => ({ catalogId: `x${i}`, instance: null, name, ...FIELDS }));
const ok = (name: string): SaveChoreResult => ({ kind: "ok", chore: chore(`id-${name}`, name) });

let root: Root;
let host: HTMLElement;

type Shell = NonNullable<ComponentProps<typeof ShellContext.Provider>["value"]>;
function mount(home: "ready" | "none" = "ready") {
  const shell = { home: { state: home === "ready" ? { kind: "ready", home: {} } : { kind: "none" } } } as unknown as Shell;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root.render(
      createElement(
        MemoryRouter,
        { initialEntries: ["/chores/catalog"] },
        createElement(
          I18nContext.Provider,
          { value: i18n },
          createElement(
            ShellContext.Provider,
            { value: shell },
            createElement(
              Routes,
              null,
              createElement(Route, { path: "/chores/catalog", element: createElement(CatalogPage) }),
              createElement(Route, { path: "/chores", element: createElement("p", { "data-testid": "chores" }, "Chores page") }),
            ),
          ),
        ),
      ),
    ),
  );
}

beforeEach(() => {
  propose.mockReset();
  create.mockReset();
  homeChores = [];
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const text = () => document.body.textContent ?? "";
const button = (name: string | RegExp) =>
  [...document.querySelectorAll<HTMLElement>("button, a")].find((el) => {
    const own = el.getAttribute("aria-label") ?? el.textContent ?? "";
    return typeof name === "string" ? own === name : name.test(own);
  })!;
const press = (el: HTMLElement) => act(async () => void el.click());
/** The Radix checkbox the review draws for a Chore, found by its label's text. */
const box = (name: string) => {
  const label = [...document.querySelectorAll("label")].find((l) => l.textContent === name)!;
  return document.getElementById(label.htmlFor)!;
};
const checked = (name: string) => box(name).getAttribute("aria-checked") === "true";
const created = () => create.mock.calls.map(([wire]) => wire.name);

/** Answers nothing, asks for suggestions and lands on the review. */
async function toReview(...names: string[]) {
  propose.mockResolvedValue({ kind: "ok", proposals: proposals(...names) });
  mount();
  await press(button("Suggest Chores"));
}

describe("CatalogPage", () => {
  it("has one h1 on each step, and focuses the review's", async () => {
    mount();
    expect([...document.querySelectorAll("h1")].map((h) => h.textContent)).toEqual(["About your Home"]);
    propose.mockResolvedValue({ kind: "ok", proposals: proposals("A") });
    await press(button("Suggest Chores"));
    const h1 = [...document.querySelectorAll("h1")];
    expect(h1.map((h) => h.textContent)).toEqual(["Suggested Chores"]);
    expect(document.activeElement).toBe(h1[0]);
  });

  it("goes to Chores when there is no Home", () => {
    mount("none");
    expect(document.querySelector("[data-testid=chores]")).not.toBeNull();
  });

  it("creates only the checked Chores, and the button counts them and is disabled at zero", async () => {
    await toReview("A", "B", "C");
    expect(button("Add 3 Chores")).toBeDefined();
    create.mockImplementation((wire) => Promise.resolve(ok(wire.name)));
    await press(box("B"));
    expect(button("Add 2 Chores")).toBeDefined();
    await press(button("Add 2 Chores"));
    expect(created()).toEqual(["A", "C"]);
  });

  it("marks a Chore the Home already has and leaves it unchecked, so it is not created again", async () => {
    homeChores = [chore("have", "B")];
    await toReview("A", "B");
    expect(text()).toContain("Already in the list");
    expect((box("B") as HTMLInputElement).getAttribute("aria-checked")).toBe("false");
    create.mockImplementation((wire) => Promise.resolve(ok(wire.name)));
    await press(button("Add 1 Chore"));
    expect(created()).toEqual(["A"]);
  });

  it("disables the button when every Chore is unchecked", async () => {
    await toReview("A", "B");
    await press(box("A"));
    await press(box("B"));
    expect((button("Add 0 Chores") as HTMLButtonElement).disabled).toBe(true);
  });

  it("names the Chores left after a partial save, and Retry sends only those", async () => {
    await toReview("A", "B", "C");
    create.mockImplementation((wire) => Promise.resolve(wire.name === "A" ? ok("A") : { kind: "error" }));
    await press(button("Add 3 Chores"));
    expect(text()).toContain("We added 1. 2 are left: B and C.");
    expect(button("Try again")).toBeDefined();
    create.mockClear();
    create.mockImplementation((wire) => Promise.resolve(ok(wire.name)));
    await press(button("Try again"));
    expect(created()).toEqual(["B", "C"]);
    expect(text()).toContain("3 Chores added. See the list");
  });

  it("shows why a Chore was refused, and unchecking it lets the rest be saved", async () => {
    await toReview("A", "B", "C");
    create.mockImplementation((wire) =>
      Promise.resolve(wire.name === "A" ? ok("A") : wire.name === "B" ? { kind: "invalid", fields: { intervalDays: "out_of_range" } } : { kind: "error" }),
    );
    await press(button("Add 3 Chores"));
    const refusal = document.querySelector("li [role=alert]");
    expect(refusal?.textContent).not.toBe("");
    expect(box("B").closest("li")!.contains(refusal)).toBe(true);
    await press(box("B"));
    expect(document.querySelector("li [role=alert]")).toBeNull();
    create.mockClear();
    create.mockImplementation((wire) => Promise.resolve(ok(wire.name)));
    await press(button("Try again"));
    expect(created()).toEqual(["C"]);
  });

  it("asks to uncheck the refused ones when nothing could be saved", async () => {
    await toReview("A", "B");
    create.mockResolvedValue({ kind: "invalid", fields: { name: "required" } });
    await press(button("Add 2 Chores"));
    expect(text()).toContain("Some Chores were not accepted. Uncheck them to add the rest.");
    await press(box("A"));
    create.mockClear();
    create.mockImplementation((wire) => Promise.resolve(ok(wire.name)));
    await press(button("Try again"));
    expect(created()).toEqual(["B"]);
  });

  it("asks before suggesting again over changed answers, and proposes only once confirmed", async () => {
    await toReview("A", "B");
    await press(box("A"));
    await press(button("Questions"));
    await press(button("More: Bedrooms"));
    propose.mockClear();
    await press(button("Suggest Chores"));
    expect(document.querySelector("[role=alertdialog]")).not.toBeNull();
    expect(propose).not.toHaveBeenCalled();
    await press(button("Suggest again"));
    expect(propose).toHaveBeenCalledTimes(1);
    expect(document.querySelector("[role=alertdialog]")).toBeNull();
    expect(checked("A")).toBe(true);
  });

  it("keeps the unchecked Chores when the answers did not change", async () => {
    await toReview("A", "B");
    await press(box("A"));
    await press(button("Questions"));
    propose.mockClear();
    await press(button("Suggest Chores"));
    expect(propose).not.toHaveBeenCalled();
    expect(checked("A")).toBe(false);
  });

  it("ends on a link to the list once everything is saved", async () => {
    await toReview("A", "B");
    create.mockImplementation((wire) => Promise.resolve(ok(wire.name)));
    await press(button("Add 2 Chores"));
    const link = button("2 Chores added. See the list") as HTMLAnchorElement;
    expect(link.getAttribute("href")).toBe("/chores");
    await press(link);
    expect(document.querySelector("[data-testid=chores]")).not.toBeNull();
  });

  it("leads back to Chores, not the questions, once something is saved", async () => {
    await toReview("A", "B");
    create.mockImplementation((wire) => Promise.resolve(wire.name === "A" ? ok("A") : { kind: "error" }));
    await press(button("Add 2 Chores"));
    expect(button("Questions")).toBeUndefined();
    expect(button("Chores")).toBeDefined();
  });

  it("leads back to Chores when every Chore saved on the first try", async () => {
    await toReview("A", "B");
    create.mockImplementation((wire) => Promise.resolve(ok(wire.name)));
    await press(button("Add 2 Chores"));
    expect(button("Questions")).toBeUndefined();
    expect(button("Chores")).toBeDefined();
  });

  it("warns and disables the button while offline", async () => {
    await toReview("A");
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await act(async () => void window.dispatchEvent(new Event("offline")));
    expect(text()).toContain("No connection. Nothing was added.");
    expect((button("Add 1 Chore") as HTMLButtonElement).disabled).toBe(true);
  });

  it("explains a failed suggest on the questions and keeps the answers", async () => {
    propose.mockResolvedValue({ kind: "offline" });
    mount();
    await press(button("Suggest Chores"));
    expect(text()).toContain("No connection. Nothing was suggested and your answers are still here.");
    expect(document.querySelectorAll("h1")).toHaveLength(1);
  });
});
