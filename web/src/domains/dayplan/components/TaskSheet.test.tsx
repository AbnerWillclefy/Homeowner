// @vitest-environment jsdom
import { act, createElement, type ComponentProps } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ShellContext } from "../../../app/components/ShellContext";
import { enUS } from "../../../shared/i18n/catalogs/en-US";
import { ptBR } from "../../../shared/i18n/catalogs/pt-BR";
import { I18nContext, type I18n } from "../../../shared/i18n/context";
import { createTranslate, type Catalogs } from "../../../shared/i18n/translate";
import { createTestQueryClient, renderWithQueryClient, type Rendered } from "../../../shared/query/testing";
import { UndoContext } from "../../../shared/undo/undoContext";
import { residentsKey } from "../../residents/api/queries";
import { rankKey } from "../../ranks/api/queries";
import { streakKey } from "../../streak/api/queries";
import type { RecordResult } from "../api/api";
import { dayPlanKey } from "../api/queries";
import { task } from "../testing/fixtures";

const recordCompletion = vi.fn<(choreId: string, body: { on: string; residentIds: string[] }) => Promise<RecordResult>>();
vi.mock("../api/api", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  recordCompletion: (choreId: string, body: { on: string; residentIds: string[] }) => recordCompletion(choreId, body),
}));
const { OtherTaskSheet } = await import("./OtherTaskSheet");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const translate = createTranslate({ "en-US": enUS, "pt-BR": ptBR } as Catalogs);

// Vaul and Radix call these; jsdom has none. A phone-wide screen, so the Sheet is a drawer and the ⋯ menu a list of buttons.
beforeEach(() => {
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.scrollIntoView ??= () => {};
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  recordCompletion.mockReset();
  flush.mockReset();
});
afterEach(() => {
  rendered?.unmount();
  rendered = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const RESIDENTS = [
  { id: "ana", you: false, name: "Ana", initials: "AN", avatarTone: "kitchen", photoUrl: null },
  { id: "bia", you: false, name: "Bia", initials: "BI", avatarTone: "pets", photoUrl: null },
  { id: "abner", you: true, name: "Abner", initials: "AB", avatarTone: "floors", photoUrl: null },
];

let rendered: Rendered | undefined;
const flush = vi.fn();

type Props = Partial<ComponentProps<typeof OtherTaskSheet>>;

function mount({ locale = "en-US" as "en-US" | "pt-BR", roster = RESIDENTS, ...props }: Props & { locale?: "en-US" | "pt-BR"; roster?: typeof RESIDENTS } = {}) {
  const shell = {
    home: { state: { kind: "ready", home: { timezone: "America/Sao_Paulo" } } },
    residents: { state: { kind: "ready", residents: roster }, byResidentId: (id: string) => roster.find((r) => r.id === id), reload: vi.fn() },
  } as unknown as NonNullable<ComponentProps<typeof ShellContext.Provider>["value"]>;
  const i18n: I18n = { locale, setLocale: () => {}, t: (key, params) => translate(locale, key, params) };
  const client = rendered?.client ?? createTestQueryClient();
  const element = () =>
    createElement(
      MemoryRouter,
      null,
      createElement(
        I18nContext.Provider,
        { value: i18n },
        createElement(
          ShellContext.Provider,
          { value: shell },
          createElement(
            UndoContext.Provider,
            { value: { flush } as never },
            createElement(OtherTaskSheet, { task: task("t1"), holders: ["ana"], today: "2026-10-11", busy: false, onClose: vi.fn(), returnFocusRef: { current: null }, ...props }),
          ),
        ),
      ),
    );
  if (rendered) rendered.rerender(element());
  else rendered = renderWithQueryClient(element(), client);
  return client;
}

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 5)));
const find = (selector: string, text?: RegExp | string) =>
  [...document.querySelectorAll<HTMLElement>(selector)].find((el) => (text === undefined ? true : typeof text === "string" ? el.textContent === text : text.test(el.getAttribute("aria-label") ?? el.textContent ?? "")));
const click = (el: HTMLElement | undefined) => {
  expect(el, "the element to click").toBeDefined();
  return act(async () => el!.click());
};
const menuButton = () => find("button", /^More actions, Chore t1/);
// Radix opens a dropdown on Enter, and runs an item on click.
const openMenu = (locale: "en" | "pt" = "en") => act(async () => void find("button", locale === "en" ? /^More actions, Chore t1/ : /^Mais ações, Chore t1/)!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
const items = () => [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')];
const saveButton = () => find("button", "Save") as HTMLButtonElement;
const boxes = () => [...document.querySelectorAll<HTMLElement>('[role="checkbox"]')];
const status = () => document.querySelector('[role="dialog"] footer [role="status"]')?.textContent;

async function openPicker() {
  await openMenu();
  await click(items().find((i) => i.textContent === "Mark as done"));
}

describe("the Sheet of another Resident's Task", () => {
  it("has no footer button and offers Mark as done in its menu, above Edit chore, in pt-BR too", async () => {
    mount({ locale: "pt-BR" });
    expect(document.querySelector('[role="dialog"] footer')).toBeNull();
    await openMenu("pt");
    expect(items().map((i) => i.textContent)).toEqual(["Registrar conclusão", "Editar o afazer"]);
  });

  it("names who has it in its subtitle, or says another Resident has it when they left the Home", async () => {
    mount({ holders: ["ana", "bia"] });
    expect(document.querySelector('[role="dialog"] header')?.textContent).toContain("· with Ana and Bia");
    mount({ holders: ["gone"] });
    expect(document.querySelector('[role="dialog"] header')?.textContent).toContain("· another Resident's");
  });

  it("opens Who did it? in the same Sheet, with the holder checked and a caption saying so", async () => {
    mount();
    await openPicker();
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
    expect(find("h2", "Who did it?")).toBeDefined();
    expect(find('[role="dialog"] [id]', "Chore t1")).toBeDefined();
    expect(boxes().map((b) => [b.textContent, b.getAttribute("aria-checked")])).toEqual([
      ["AN" + "AnaHad it", "true"],
      ["BI" + "Bia", "false"],
      ["AB" + "Abner", "false"],
    ]);
    expect(status()).toBe("1 picked");
    expect(saveButton().disabled).toBe(false);
  });

  it("disables Save with its reason in text until as many as the Chore takes are checked", async () => {
    mount({ task: { ...task("t1"), people: 2 }, holders: ["ana", "bia"] });
    await openPicker();
    expect(boxes().map((b) => b.getAttribute("aria-checked"))).toEqual(["true", "true", "false"]);
    await click(boxes()[1]);
    expect(saveButton().disabled).toBe(true);
    expect(status()).toBe("Pick 1 more to save");
    await click(boxes()[2]);
    expect(saveButton().disabled).toBe(false);
    expect(status()).toBe("2 picked");
  });

  it("leaves a holder who left the Home unchecked and asks for as many as the Chore takes", async () => {
    mount({ holders: ["gone"] });
    await openPicker();
    expect(boxes().every((b) => b.getAttribute("aria-checked") === "false")).toBe(true);
    expect(saveButton().disabled).toBe(true);
  });

  it("records for today in the Home's zone, after a held write goes first, and says who it was recorded for", async () => {
    // 02:30 UTC on the 16th: still the 15th in São Paulo, already the 16th on this machine's UTC clock.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2030-01-16T02:30:00Z"));
    const order: string[] = [];
    flush.mockImplementation(() => void order.push("flush"));
    recordCompletion.mockImplementation(async () => (order.push("record"), { kind: "ok", completionId: "k1" }));
    const client = mount({ task: { ...task("t1"), people: 2 }, holders: ["ana", "bia"] });
    const invalidated = vi.spyOn(client, "invalidateQueries");
    await openPicker();
    await click(saveButton());
    await settle();
    expect(recordCompletion).toHaveBeenCalledWith("c-t1", { on: "2030-01-15", residentIds: ["ana", "bia"] });
    expect(order).toEqual(["flush", "record"]);
    expect(invalidated.mock.calls.map(([filter]) => filter?.queryKey)).toEqual(expect.arrayContaining([dayPlanKey, streakKey, rankKey, residentsKey]));
    // Back on the Task, with the outcome and no Desfazer; recording again is not offered.
    expect(find("h2", "Chore t1")).toBeDefined();
    expect(document.querySelector('[role="dialog"] footer [role="status"]')?.textContent).toBe("Recorded for Ana and Bia. To correct it, open History.");
    expect(find("button", /Undo/)).toBeUndefined();
    await openMenu();
    expect(items().map((i) => i.textContent)).toEqual(["Edit the Chore"]);
  });

  it("says in the app's words that it was already recorded, and offers nothing more to record", async () => {
    recordCompletion.mockResolvedValue({ kind: "conflict", code: "already_recorded" });
    mount();
    await openPicker();
    await click(saveButton());
    await settle();
    expect(document.querySelector('[role="dialog"] footer')?.textContent).toContain("This was already recorded. See it in History.");
    expect(find("h2", "Chore t1")).toBeDefined();
  });

  it.each([
    [{ kind: "offline" }, "You seem to be offline"],
    [{ kind: "error" }, "Something went wrong"],
    [{ kind: "invalid", code: "not_a_resident" }, "That choice could not be saved"],
  ] as const)("keeps the picker and its choice open after %j, so Save can be tried again", async (result, text) => {
    recordCompletion.mockResolvedValueOnce(result).mockResolvedValueOnce({ kind: "ok", completionId: "k1" });
    mount();
    await openPicker();
    await click(saveButton());
    await settle();
    expect(find("h2", "Who did it?")).toBeDefined();
    expect(document.querySelector('[role="dialog"] footer [role="alert"]')?.textContent).toContain(text);
    expect(boxes()[0]!.getAttribute("aria-checked")).toBe("true");
    await click(saveButton());
    await settle();
    expect(recordCompletion).toHaveBeenCalledTimes(2);
    expect(find("h2", "Chore t1")).toBeDefined();
  });

  it("disables the menu item, and Save once it is open, while the plan is busy or offline", async () => {
    mount();
    await openPicker();
    expect(saveButton().disabled).toBe(false);
    mount({ busy: true });
    expect(saveButton().disabled).toBe(true);
    await click(find("button", /^Back/));
    await openMenu();
    expect(items().find((i) => i.textContent === "Mark as done")!.getAttribute("aria-disabled")).toBe("true");
  });

  it("keeps Save disabled while the write is in flight, so it cannot be sent twice", async () => {
    let finish!: (r: RecordResult) => void;
    recordCompletion.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    mount();
    await openPicker();
    await click(saveButton());
    await settle();
    expect(saveButton().disabled).toBe(true);
    expect(saveButton().getAttribute("aria-busy")).toBe("true");
    await click(saveButton());
    expect(recordCompletion).toHaveBeenCalledTimes(1);
    await act(async () => finish({ kind: "ok", completionId: "k1" }));
  });

  it("returns focus to the menu button when Back closes the picker", async () => {
    mount();
    await openPicker();
    await click(find("button", /^Back/));
    expect(find("h2", "Chore t1")).toBeDefined();
    expect(document.activeElement).toBe(menuButton());
  });

  it("shows no Mark as done on a Task of your own or the pool", async () => {
    // The Sheet is the same component: only the actions `actionsFor` gives decide, and role other is the only one with it.
    const { actionsFor } = await import("../logic/actions");
    expect(["mine", "pool"].flatMap((role) => actionsFor(task("t1"), role as "mine" | "pool").menu)).not.toContain("markDone");
  });
});
