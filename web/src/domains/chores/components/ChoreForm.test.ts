// @vitest-environment jsdom
import { act, createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mountWithI18n } from "../../../shared/ui/testing";
import { ptBR } from "../../../shared/i18n/catalogs/pt-BR";
import { enUS } from "../../../shared/i18n/catalogs/en-US";
import { I18nContext } from "../../../shared/i18n/context";
import { createTranslate, type Catalogs } from "../../../shared/i18n/translate";
import type { Resident } from "../../residents/api/api";
import { chore } from "../testing/fixtures";
import { emptyForm } from "../logic/form";

// jsdom lacks what Radix Select and Menu call when they open.
Element.prototype.scrollIntoView ??= () => {};
Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.releasePointerCapture ??= () => {};
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const api = vi.hoisted(() => ({ setResponsible: vi.fn(), clearResponsible: vi.fn(), updateChore: vi.fn() }));
vi.mock("../api/api", async (original) => ({ ...(await original<typeof import("../api/api")>()), ...api }));

import { ChoreForm } from "./ChoreForm";

const RESIDENTS = [
  { id: "r1", you: true, name: "Ana" },
  { id: "r2", you: false, name: "Bia" },
] as Resident[];

const base = { mode: "create" as const, idKey: "t", categories: ["kitchen"], demands: ["lifting"], onCancel: () => {} };

function props(over: Record<string, unknown> = {}) {
  return {
    ...base,
    initial: { ...emptyForm(), name: "Lavar a louça", category: "kitchen" },
    save: vi.fn(() => Promise.resolve({ kind: "ok" as const, chore: chore("c1", "Lavar a louça") })),
    onSaved: vi.fn(),
    responsible: { residents: RESIDENTS, reloadResidents: vi.fn(), onStored: vi.fn(), existing: null },
    ...over,
  };
}

// The form is always a Sheet, which reads the viewport (a phone) and draws in a portal on the body.
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
});
const container = () => document.body;

const keydown = (el: Element, key: string) => act(() => void el.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })));

/** The Radix Select trigger named by its visible label. */
const combo = (root: ParentNode, label: string) =>
  [...root.querySelectorAll<HTMLButtonElement>("[role=combobox]")].find((el) => document.getElementById(el.getAttribute("aria-labelledby") ?? "")?.textContent === label)!;

/** Opens a select the way a keyboard does and lists its options. */
function optionsOf(trigger: HTMLElement): string[] {
  keydown(trigger, "Enter");
  return [...document.querySelectorAll("[role=option]")].map((o) => o.textContent ?? "");
}

/** Chooses an option of a select by its text, with the keyboard. */
function pick(trigger: HTMLElement, option: string) {
  optionsOf(trigger);
  keydown([...document.querySelectorAll("[role=option]")].find((o) => o.textContent === option)!, "Enter");
}

describe("ChoreForm Responsible field", () => {
  const { render } = mountWithI18n();
  const select = () => combo(container(), "Responsible");
  const submit = () => act(async () => void container().querySelector("form")!.requestSubmit());
  const choose = (name: string) => pick(select(), name);
  const refusalAlert = () => document.getElementById(select().getAttribute("aria-describedby") ?? "");

  it("defaults to Nobody and lists the Residents", () => {
    render(createElement(ChoreForm, props()));
    expect(select().textContent).toContain("Nobody");
    expect(optionsOf(select())).toEqual(["Nobody", "Ana", "Bia"]);
  });

  it("is absent where the form is given no field (onboarding)", () => {
    render(createElement(ChoreForm, props({ responsible: undefined })));
    expect(select()).toBeUndefined();
  });

  it("is disabled and shows only the current value while the Residents are not ready", () => {
    const withBia = { ...emptyForm(), responsible: "r2" };
    render(createElement(ChoreForm, props({ initial: withBia, responsible: { ...props().responsible, residents: null } })));
    expect(select().disabled).toBe(true);
    expect(select().textContent).toContain("Someone");
  });

  it("saves the Chore, then the chosen Resident", async () => {
    api.setResponsible.mockResolvedValue({ kind: "ok" });
    const p = props();
    render(createElement(ChoreForm, p));
    await choose("Bia");
    await submit();
    expect(p.save).toHaveBeenCalledTimes(1);
    expect(api.setResponsible).toHaveBeenCalledWith("c1", "r2");
    expect(p.onSaved.mock.calls[0]![0].responsibleResidentId).toBe("r2");
  });

  it("clears the Resident when Nobody is chosen on a Chore that had one", async () => {
    api.clearResponsible.mockResolvedValue({ kind: "ok" });
    const existing = { ...chore("c1", "Lavar a louça"), responsibleResidentId: "r2" };
    const p = props({
      mode: "edit",
      initial: { ...emptyForm(), name: "Lavar a louça", responsible: "r2" },
      save: vi.fn(() => Promise.resolve({ kind: "ok" as const, chore: existing })),
      responsible: { ...props().responsible, existing },
    });
    render(createElement(ChoreForm, p));
    await choose("Nobody");
    await submit();
    expect(api.clearResponsible).toHaveBeenCalledWith("c1");
    expect(p.onSaved.mock.calls[0]![0].responsibleResidentId).toBeNull();
  });

  it("leaves the Resident alone when an edit does not touch the field", async () => {
    const existing = { ...chore("c1", "Lavar a louça"), responsibleResidentId: "r2" };
    const p = props({
      mode: "edit",
      initial: { ...emptyForm(), name: "Lavar a louça", responsible: "r2" },
      save: vi.fn(() => Promise.resolve({ kind: "ok" as const, chore: existing })),
      responsible: { ...props().responsible, existing },
    });
    render(createElement(ChoreForm, p));
    await submit();
    expect(api.setResponsible).not.toHaveBeenCalled();
    expect(api.clearResponsible).not.toHaveBeenCalled();
    expect(p.onSaved.mock.calls[0]![0].responsibleResidentId).toBe("r2");
  });

  it("keeps a responsible Resident the stale list lacks when an edit does not touch the field", async () => {
    const existing = { ...chore("c1", "Lavar a louça"), responsibleResidentId: "r9" };
    const p = props({
      mode: "edit",
      initial: { ...emptyForm(), name: "Lavar a louça", responsible: "r9" },
      save: vi.fn(() => Promise.resolve({ kind: "ok" as const, chore: existing })),
      responsible: { ...props().responsible, existing },
    });
    render(createElement(ChoreForm, p));
    await submit();
    expect(api.clearResponsible).not.toHaveBeenCalled();
    expect(api.setResponsible).not.toHaveBeenCalled();
    expect(p.onSaved).toHaveBeenCalledTimes(1);
  });

  it("explains a refusal naming the Resident, ties it to the field and keeps what was typed", async () => {
    api.setResponsible.mockResolvedValue({ kind: "restricted", residentId: "r2", restrictedBy: ["heavy_lifting"], restrictedByChore: false });
    const p = props();
    render(createElement(ChoreForm, p));
    await choose("Bia");
    await submit();
    const alert = refusalAlert()!;
    expect(alert.getAttribute("role")).toBe("alert");
    expect(alert.textContent).toContain("Bia");
    expect(alert.textContent).toContain("Heavy lifting");
    expect(select().textContent).toContain("Bia");
    expect(container().querySelector<HTMLInputElement>("input[type=text]")!.value).toBe("Lavar a louça");
    expect(p.onSaved).not.toHaveBeenCalled();
    expect(p.responsible.onStored).toHaveBeenCalledTimes(1);
  });

  it("says a Resident is gone and reads the list again", async () => {
    api.setResponsible.mockResolvedValue({ kind: "unknown-resident" });
    const p = props();
    render(createElement(ChoreForm, p));
    await choose("Bia");
    await submit();
    expect(refusalAlert()!.textContent).toContain("no longer in the Home");
    expect(p.responsible.reloadResidents).toHaveBeenCalledTimes(1);
  });

  it("submits Nobody once the reloaded list no longer holds the departed Resident", async () => {
    api.setResponsible.mockResolvedValue({ kind: "unknown-resident" });
    api.updateChore.mockResolvedValue({ kind: "ok", chore: chore("c1", "Lavar a louça") });
    const p = props();
    render(createElement(ChoreForm, p));
    await choose("Bia");
    await submit();
    expect(api.setResponsible).toHaveBeenCalledTimes(1);
    await render(createElement(ChoreForm, { ...p, responsible: { ...p.responsible, residents: [RESIDENTS[0]!] } }));
    expect(select().textContent).toContain("Nobody");
    expect(refusalAlert()!.getAttribute("role")).toBe("alert");
    await submit();
    expect(api.setResponsible).toHaveBeenCalledTimes(1);
    expect(p.onSaved).toHaveBeenCalledTimes(1);
  });

  it("drops the refusal when another Resident or Nobody is chosen", async () => {
    api.setResponsible.mockResolvedValue({ kind: "restricted", residentId: "r2", restrictedBy: ["heavy_lifting"], restrictedByChore: false });
    render(createElement(ChoreForm, props()));
    await choose("Bia");
    await submit();
    expect(refusalAlert()!.getAttribute("role")).toBe("alert");
    await choose("Nobody");
    expect(refusalAlert()?.getAttribute("role")).not.toBe("alert");
    expect(select().getAttribute("aria-invalid")).not.toBe("true");
  });
});

describe("ChoreForm Responsible field in pt-BR", () => {
  const { render } = mountWithI18n();

  it("is labelled Responsável and carries the Resident-can-still-take hint", () => {
    const translate = createTranslate({ "en-US": enUS, "pt-BR": ptBR } as Catalogs);
    const t = (key: Parameters<typeof translate>[1], params?: Record<string, string | number>) => translate("pt-BR", key, params);
    render(createElement(I18nContext.Provider, { value: { locale: "pt-BR", setLocale: () => {}, t } }, createElement(ChoreForm, props())));
    expect(document.body.textContent).toContain("Responsável");
    expect(document.body.textContent).toContain("Qualquer morador ainda pode pegar ou concluir.");
  });
});

describe("ChoreForm in a Sheet", () => {
  const { render } = mountWithI18n();
  const sheet = () => document.body.querySelector<HTMLElement>("[role=dialog]")!;
  const button = (name: string) => [...sheet().querySelectorAll("button")].find((b) => b.textContent?.includes(name))!;
  const closeButton = () => button("Close");
  const open = (over: Record<string, unknown> = {}) => {
    render(createElement(ChoreForm, props(over)));
  };

  it("is a dialog named by the heading, with Save pinned outside the form and tied to it", () => {
    open({ mode: "edit" });
    expect(sheet().getAttribute("aria-labelledby")).toBeTruthy();
    expect(sheet().textContent).toContain("Edit Chore");
    const save = button("Save");
    expect(save.getAttribute("type")).toBe("submit");
    expect(sheet().querySelector("form")!.id).toBe(save.getAttribute("form"));
    expect(sheet().querySelector("form")!.contains(save)).toBe(false);
  });

  const menuTrigger = () => [...sheet().querySelectorAll("button")].find((b) => b.textContent?.includes("More actions"));

  it("puts Delete in the header menu, not the footer, and only when the caller can delete", () => {
    open();
    expect(menuTrigger()).toBeUndefined();
    expect(button("Delete Chore")).toBeUndefined();
    const onDelete = vi.fn();
    open({ onDelete });
    expect(button("Delete Chore")).toBeUndefined();
    expect(sheet().querySelector("header")!.contains(menuTrigger()!)).toBe(true);
    keydown(menuTrigger()!, "Enter");
    expect(document.querySelector("[role=menu]")!.closest("[role=dialog]")).toBeNull();
    keydown(document.querySelector("[role=menuitem]")!, "Enter");
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it("has one footer button, Save", () => {
    open({ mode: "edit", onDelete: () => {} });
    expect(sheet().querySelectorAll("footer button")).toHaveLength(1);
    expect(sheet().querySelector("footer button")!.textContent).toBe("Save");
  });

  it("closes through its close button when idle, and stays open while the write is out", async () => {
    const onCancel = vi.fn();
    let answer!: (r: { kind: "ok"; chore: ReturnType<typeof chore> }) => void;
    open({ onCancel, save: () => new Promise((resolve) => (answer = resolve)) });
    act(() => closeButton().click());
    expect(onCancel).toHaveBeenCalledTimes(1);

    await act(async () => void sheet().querySelector("form")!.requestSubmit());
    act(() => closeButton().click());
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(sheet()).not.toBeNull();
    await act(async () => answer({ kind: "ok", chore: chore("c1", "Lavar a louça") }));
  });
});

describe("ChoreForm fields", () => {
  const { render } = mountWithI18n();
  const open = (initial: Partial<ReturnType<typeof emptyForm>> = {}, over: Record<string, unknown> = {}) => {
    const p = props({ ...over, initial: { ...emptyForm(), name: "Lavar a louça", category: "kitchen", ...initial } });
    render(createElement(ChoreForm, p));
    return p;
  };
  const radio = (name: string) => [...container().querySelectorAll<HTMLElement>("[role=radio]")].find((r) => r.getAttribute("aria-label") === name || r.textContent === name)!;
  const stepButton = (name: string) => container().querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)!;
  const shown = () => container().querySelector("output")!.textContent;
  const submit = () => act(async () => void container().querySelector("form")!.requestSubmit());
  const more = () => container().querySelector<HTMLDetailsElement>("details")!;

  it("names each Effort digit by its level and shows the level under the control", () => {
    open({ baseEffort: 4 });
    expect(radio("Heavy").textContent).toBe("4");
    expect(radio("Very light").textContent).toBe("1");
    expect(container().textContent).toContain("Heavy");
  });

  it("saves the Effort and Importance chosen on their segmented controls", async () => {
    const p = open();
    act(() => radio("Very heavy").click());
    act(() => radio("Essential").click());
    await submit();
    expect(p.save).toHaveBeenCalledWith(expect.objectContaining({ baseEffort: 5, importance: "essential" }));
  });

  it("opens a one-off Chore at 0 and saves null", async () => {
    const p = open({ intervalDays: "" });
    expect(shown()).toBe("One-off");
    await submit();
    expect(p.save).toHaveBeenCalledWith(expect.objectContaining({ intervalDays: null }));
  });

  it("goes from One-off to 1 with + and saves 1", async () => {
    const p = open({ intervalDays: "" });
    act(() => stepButton("More days").click());
    expect(shown()).toBe("1");
    await submit();
    expect(p.save).toHaveBeenCalledWith(expect.objectContaining({ intervalDays: 1 }));
  });

  it("steps 1 down to One-off and stops there", () => {
    open({ intervalDays: "1" });
    act(() => stepButton("Fewer days").click());
    expect(shown()).toBe("One-off");
    act(() => stepButton("Fewer days").click());
    expect(shown()).toBe("One-off");
  });

  it("stops at 365 days", () => {
    open({ intervalDays: "365" });
    act(() => stepButton("More days").click());
    expect(shown()).toBe("365");
  });

  it("keeps More options closed for a Chore with no weekdays and one person", () => {
    open();
    expect(more().open).toBe(false);
  });

  it("opens More options by itself for a Chore with weekdays", () => {
    open({ allowedWeekdays: [1] });
    expect(more().open).toBe(true);
  });

  it("opens More options for a Chore that takes two people", () => {
    open({ people: 2 });
    expect(more().open).toBe(true);
  });

  it("opens More options for an API field error on its fields", () => {
    open({}, { initialErrors: { allowedWeekdays: "invalid" } });
    expect(more().open).toBe(true);
    expect(container().textContent).not.toContain("undefined");
  });

  it("opens More options when a save is refused on a field inside it", async () => {
    open({}, { save: vi.fn(() => Promise.resolve({ kind: "invalid" as const, fields: { people: "invalid" } })) });
    expect(more().open).toBe(false);
    await submit();
    expect(more().open).toBe(true);
  });

  it("offers a Switch for Builds up and checkboxes for Demands", () => {
    open();
    expect(container().querySelector("[role=switch]")).not.toBeNull();
    expect(container().querySelector("input[type=checkbox]:not([aria-hidden])")).toBeNull();
    expect(container().querySelector("[role=checkbox]")).not.toBeNull();
  });

  it("has no radios for the interval and no footer-style Delete inline", () => {
    open({}, { onDelete: () => {} });
    expect(container().querySelector("input[type=radio]")).toBeNull();
    expect(container().textContent).not.toContain("Delete Chore");
  });

  it("lists the Categories as options and shows the chosen one in the trigger", () => {
    open();
    const trigger = combo(container(), "Category");
    expect(trigger.textContent).toContain("Kitchen");
    expect(trigger.querySelector("svg, span")).not.toBeNull();
  });
});
