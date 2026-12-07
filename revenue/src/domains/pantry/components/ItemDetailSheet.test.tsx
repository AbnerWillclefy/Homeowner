import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HIDE_VALUES_STORAGE_KEY, HideValuesProvider } from "../../../shared/HideValues";
import { renderApp } from "../../../testing";
import * as api from "../api";
import type { ItemDetail, PantryItem } from "../api";
import { PantryPage } from "../PantryPage";

Element.prototype.hasPointerCapture ??= () => false;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

vi.mock("../api", async (original) => ({ ...(await original<typeof import("../api")>()), getPantry: vi.fn(), getItem: vi.fn(), markRanOut: vi.fn(), changeRanOutDate: vi.fn(), undoRanOut: vi.fn(), updateItem: vi.fn(), deleteItem: vi.fn() }));
vi.mock("../../bills/api", async (original) => ({ ...(await original<typeof import("../../bills/api")>()), getBills: vi.fn().mockResolvedValue([]) }));
vi.mock("../../sources/api", async (original) => ({ ...(await original<typeof import("../../sources/api")>()), getSources: vi.fn().mockResolvedValue({ sources: [], items: [], importing: false, lastSyncedAt: null }) }));

const RICE: PantryItem = { id: "p1", name: "Arroz", preferredBrand: "Tio João", fixed: true, state: "in_stock", ranOutOn: null, unitKind: "weight" };
const BEANS: PantryItem = { ...RICE, id: "p2", name: "Feijão", preferredBrand: null, fixed: false };
const price = (issuedOn: string, unitPriceCents: number, storeName: string) => ({ issuedOn, unitPriceCents, storeName });
// Newest first, as the API sends them.
const PRICES = [price("2030-01-02", 2790, "Bom Preço"), price("2029-12-01", 2400, "Atacadão"), price("2029-10-15", 2650, "Bom Preço")];
const COUNTED: PantryItem = { ...RICE, avgDurationDays: 22, durationAmountMilli: 500 };
const detail = (over: Partial<ItemDetail> = {}): ItemDetail => ({ item: COUNTED, avgDurationDays: 22, prices: PRICES, ...over });
const serve = (d: ItemDetail) => vi.mocked(api.getItem).mockResolvedValue({ kind: "ok", detail: d });

const open = (locale: "pt-BR" | "en" = "en") => renderApp(<HideValuesProvider><PantryPage /></HideValuesProvider>, { path: "/pantry", locale });
const openRice = async (locale: "pt-BR" | "en" = "en") => {
  const view = open(locale);
  await userEvent.click(await screen.findByRole("button", { name: "Arroz" }));
  return { ...view, sheet: await screen.findByRole("dialog") };
};

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.mocked(api.getPantry).mockReset().mockResolvedValue([RICE, BEANS]);
  vi.mocked(api.getItem).mockReset();
  vi.mocked(api.markRanOut).mockReset().mockResolvedValue({ kind: "ok" });
  vi.mocked(api.changeRanOutDate).mockReset().mockResolvedValue({ kind: "ok" });
  vi.mocked(api.undoRanOut).mockReset();
  vi.mocked(api.updateItem).mockReset();
  vi.mocked(api.deleteItem).mockReset().mockResolvedValue({ kind: "ok" });
});
afterEach(() => vi.unstubAllGlobals());

describe("an item with purchases", () => {
  it("shows its head, the average, the last price with store and date, and the chart's alternative", async () => {
    serve(detail());
    const { sheet } = await openRice();
    expect(within(sheet).getByRole("heading", { name: "Arroz" })).toBeTruthy();
    expect(within(sheet).getByText("Tio João")).toBeTruthy();
    expect(within(sheet).getByText("Always buy")).toBeTruthy();
    expect(await within(sheet).findByText("500 g last ~22 days")).toBeTruthy();
    expect(within(sheet).getByText("Last price")).toBeTruthy();
    expect(within(sheet).getAllByText(/R\$\s?27[,.]90/)).toHaveLength(2); // the card and the chart's alternative
    expect(within(sheet).getByText("Bom Preço · Jan 2")).toBeTruthy();
    expect(within(sheet).getByRole("img").getAttribute("aria-label")).toMatch(/Price of Arroz: last .*27.*lowest .*24/);
    expect(within(sheet).getByText(/Lowest price .*24.* on Dec 1/)).toBeTruthy();
    expect(api.getItem).toHaveBeenCalledWith("p1");
  });

  it("says one day in the singular, in pt-BR", async () => {
    serve(detail({ avgDurationDays: 1, item: { ...COUNTED, avgDurationDays: 1, durationAmountMilli: 1000 } }));
    const { sheet } = await openRice("pt-BR");
    expect(await within(sheet).findByText("1 kg dura ~1 dia")).toBeTruthy();
    expect(within(sheet).getByText("Duração")).toBeTruthy();
  });

  it.each([
    ["pt-BR", 500, "weight", 22, "500 g duram ~22 dias"],
    ["pt-BR", 1500, "weight", 5, "1,5 kg dura ~5 dias"],
    ["pt-BR", 2000, "count", 12, "2 un duram ~12 dias"],
    ["pt-BR", 1000, "count", 1, "1 un dura ~1 dia"],
    ["en", 1000, "weight", 3, "1 kg lasts ~3 days"],
    ["en", 2000, "count", 12, "2 pcs last ~12 days"],
    ["en", 1000, "count", 1, "1 pcs lasts ~1 day"],
  ] as const)("shows how long the usual amount lasts, in %s: %i %s, %i days", async (locale, amount, kind, days, text) => {
    serve(detail({ avgDurationDays: days, item: { ...COUNTED, unitKind: kind, avgDurationDays: days, durationAmountMilli: amount } }));
    const { sheet } = await openRice(locale);
    expect(await within(sheet).findByText(text)).toBeTruthy();
  });

  it("holds a place for the forecast and computes nothing", async () => {
    serve(detail());
    const { sheet } = await openRice();
    expect(await within(sheet).findByText("coming soon", { exact: false })).toBeTruthy();
    expect(within(sheet).getByText("Forecast")).toBeTruthy();
  });

  it("replaces the chart with a line of text for a single purchase", async () => {
    serve(detail({ prices: [PRICES[0]!] }));
    const { sheet } = await openRice();
    expect(await within(sheet).findByText(/Only one purchase/)).toBeTruthy();
    expect(within(sheet).queryByRole("img")).toBeNull();
  });

  it("hides the last price and the chart's amounts when values are hidden", async () => {
    localStorage.setItem(HIDE_VALUES_STORAGE_KEY, "1");
    serve(detail());
    const { sheet } = await openRice();
    await within(sheet).findByText("500 g last ~22 days");
    expect(sheet.textContent).not.toMatch(/27[,.]90/);
    expect(sheet.textContent).not.toMatch(/24[,.]00/);
    expect(within(sheet).getByRole("img").getAttribute("aria-label")).toContain("hidden value");
  });

  it("asks Ran out from the sheet, closes it and marks the item", async () => {
    serve(detail());
    const { sheet } = await openRice();
    await userEvent.click(await within(sheet).findByRole("button", { name: "Ran out" }));
    await waitFor(() => expect(api.markRanOut).toHaveBeenCalledWith("p1"));
    expect(vi.mocked(api.markRanOut).mock.calls[0]).toHaveLength(1);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("the item's actions", () => {
  it("opens the edit form from Rename, with all three fields, and closes the item's Sheet", async () => {
    serve(detail());
    const { sheet } = await openRice();
    await userEvent.click(within(sheet).getByRole("button", { name: "Rename" }));
    const form = within(await screen.findByRole("dialog", { name: "Edit item" }));
    expect(form.getByRole("textbox", { name: "Name" })).toHaveProperty("value", "Arroz");
    expect(form.getByRole("textbox", { name: /Preferred brand/ })).toHaveProperty("value", "Tio João");
    expect(form.getByRole("checkbox", { name: "Always buy" })).toBeTruthy();
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });

  it("asks before Delete, then deletes", async () => {
    serve(detail());
    const { sheet } = await openRice();
    await userEvent.click(within(sheet).getByRole("button", { name: "Delete" }));
    const ask = within(await screen.findByRole("alertdialog"));
    expect(api.deleteItem).not.toHaveBeenCalled();
    await userEvent.click(ask.getByRole("button", { name: "Delete" }));
    expect(api.deleteItem).toHaveBeenCalledWith("p1");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("has no Ran out for an item that already ran out, and still has Rename and Delete", async () => {
    vi.mocked(api.getPantry).mockResolvedValue([{ ...RICE, state: "ran_out", ranOutOn: "2030-01-08" }]);
    serve(detail());
    const { sheet } = await openRice();
    expect(within(sheet).queryByRole("button", { name: "Ran out" })).toBeNull();
    expect(within(sheet).getByRole("button", { name: "Rename" })).toBeTruthy();
    expect(within(sheet).getByRole("button", { name: "Delete" })).toBeTruthy();
  });

  it("says them in pt-BR", async () => {
    serve(detail());
    const { sheet } = await openRice("pt-BR");
    for (const name of ["Acabou", "Renomear", "Excluir"]) expect(within(sheet).getByRole("button", { name })).toBeTruthy();
  });
});

describe("a write still pending", () => {
  it("disables Ran out, Rename and Delete while the item's write is pending", async () => {
    serve(detail());
    vi.mocked(api.undoRanOut).mockReturnValue(new Promise(() => {}));
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Mark as ran out: Arroz" }));
    await userEvent.click(await screen.findByRole("button", { name: "Undo" }));
    await userEvent.click(await screen.findByRole("button", { name: "Arroz" }));
    const sheet = within(await screen.findByRole("dialog"));
    for (const name of ["Ran out", "Rename", "Delete"]) {
      const b = sheet.getByRole("button", { name });
      expect(b.hasAttribute("disabled") || b.getAttribute("aria-disabled") === "true").toBe(true);
    }
  });

  it("cannot be asked Ran out again while its undo is in flight", async () => {
    serve(detail());
    vi.mocked(api.undoRanOut).mockReturnValue(new Promise(() => {}));
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Mark as ran out: Arroz" }));
    await userEvent.click(await screen.findByRole("button", { name: "Undo" }));
    await userEvent.click(await screen.findByRole("button", { name: "Arroz" }));
    const button = await within(await screen.findByRole("dialog")).findByRole("button", { name: "Ran out" });
    expect(button.hasAttribute("disabled") || button.getAttribute("aria-disabled") === "true").toBe(true);
    expect(api.markRanOut).toHaveBeenCalledTimes(1);
  });
});

describe("the unit kind", () => {
  const kind = (sheet: HTMLElement, name: "Weight" | "Unit") => within(within(sheet).getByRole("radiogroup", { name: "Measure by" })).getByRole("radio", { name });
  it("shows the kind and PATCHes the other one, reading the Pantry and the item again", async () => {
    serve(detail());
    vi.mocked(api.updateItem).mockResolvedValue({ kind: "ok" });
    const { sheet } = await openRice();
    await within(sheet).findByText("500 g last ~22 days");
    expect(kind(sheet, "Weight").getAttribute("aria-checked")).toBe("true");
    expect(kind(sheet, "Unit").getAttribute("aria-checked")).toBe("false");
    const reads = vi.mocked(api.getItem).mock.calls.length;
    serve(detail({ item: { ...RICE, unitKind: "count" } }));
    await userEvent.click(kind(sheet, "Unit"));
    expect(api.updateItem).toHaveBeenCalledWith("p1", { unitKind: "count" });
    await waitFor(() => expect(vi.mocked(api.getItem).mock.calls.length).toBeGreaterThan(reads));
    await waitFor(() => expect(kind(sheet, "Unit").getAttribute("aria-checked")).toBe("true"));
    expect(within(sheet).queryByRole("alert")).toBeNull();
  });

  it("is inert and keeps the choice on screen until the write answers, and does not update the duration itself", async () => {
    serve(detail());
    let answer: (r: { kind: "ok" }) => void = () => {};
    vi.mocked(api.updateItem).mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { sheet } = await openRice();
    await within(sheet).findByText("500 g last ~22 days");
    await userEvent.click(kind(sheet, "Unit"));
    expect(kind(sheet, "Unit").getAttribute("aria-checked")).toBe("true");
    expect(kind(sheet, "Weight").hasAttribute("disabled")).toBe(true);
    expect(within(sheet).getByText("500 g last ~22 days")).toBeTruthy();
    answer({ kind: "ok" });
  });

  it("puts the old kind back and shows the error inside the sheet when the write fails", async () => {
    serve(detail());
    vi.mocked(api.updateItem).mockResolvedValue({ kind: "error" });
    const { sheet } = await openRice();
    await within(sheet).findByText("500 g last ~22 days");
    await userEvent.click(kind(sheet, "Unit"));
    expect((await within(sheet).findByRole("alert")).textContent).toContain("Couldn't change it.");
    expect(kind(sheet, "Weight").getAttribute("aria-checked")).toBe("true");
    expect(kind(sheet, "Weight").hasAttribute("disabled")).toBe(false);
  });

  it("is hidden for an item with no kind and for one never bought", async () => {
    serve(detail({ item: { ...RICE, unitKind: null } }));
    const first = await openRice();
    await within(first.sheet).findByText("Last price");
    expect(within(first.sheet).queryByRole("radiogroup", { name: "Measure by" })).toBeNull();
    first.unmount();
    serve(detail({ prices: [], avgDurationDays: null }));
    const second = await openRice();
    await within(second.sheet).findByText("Never bought");
    expect(within(second.sheet).queryByRole("radiogroup", { name: "Measure by" })).toBeNull();
  });

  it("says it in pt-BR", async () => {
    serve(detail());
    const { sheet } = await openRice("pt-BR");
    await within(sheet).findByText("500 g duram ~22 dias");
    expect(within(sheet).getByRole("radiogroup", { name: "Medir por" })).toBeTruthy();
    expect(within(sheet).getByRole("radio", { name: "Peso" })).toBeTruthy();
    expect(within(sheet).getByRole("radio", { name: "Unidade" })).toBeTruthy();
  });
});

describe("an item that cannot show numbers yet", () => {
  it("says never bought, with no zeros and no chart", async () => {
    serve(detail({ avgDurationDays: null, prices: [] }));
    const { sheet } = await openRice();
    expect(await within(sheet).findByText("Never bought")).toBeTruthy();
    expect(sheet.textContent).not.toContain("0,00");
    expect(sheet.textContent).not.toContain("0.00");
    expect(within(sheet).queryByRole("img")).toBeNull();
    expect(within(sheet).queryByText("Last price")).toBeNull();
  });

  it("explains the missing average when bought but never finished, and still shows the price", async () => {
    serve(detail({ avgDurationDays: null, item: RICE }));
    const { sheet } = await openRice();
    expect(await within(sheet).findByText(/Mark "Ran out" once/)).toBeTruthy();
    expect(within(sheet).queryByText(/days?$/)).toBeNull();
    expect(within(sheet).queryByText(/lasts?\b.*~/)).toBeNull();
    expect(within(sheet).getByText("Last price")).toBeTruthy();
  });
});

describe("loading, failing and a deleted item", () => {
  it("shows a loading state, then an error with Retry that recovers", async () => {
    vi.mocked(api.getItem).mockRejectedValueOnce(new Error("down"));
    const { sheet } = await openRice();
    expect((await within(sheet).findByRole("alert")).textContent).toContain("Couldn't load the item.");
    expect(within(sheet).queryByText("Never bought")).toBeNull();
    serve(detail());
    await userEvent.click(within(sheet).getByRole("button", { name: "Retry" }));
    expect(await within(sheet).findByText("500 g last ~22 days")).toBeTruthy();
  });

  it("shows a loading state while it reads", async () => {
    vi.mocked(api.getItem).mockReturnValue(new Promise(() => {}));
    const { sheet } = await openRice();
    expect(within(sheet).getByLabelText("Loading the item")).toBeTruthy();
  });

  it("closes on a 404 and reads the Pantry again", async () => {
    vi.mocked(api.getItem).mockResolvedValue({ kind: "not-found" });
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Arroz" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(api.getPantry).toHaveBeenCalledTimes(2));
  });
});

describe("closing", () => {
  it("returns focus to the row's name button", async () => {
    serve(detail());
    const { sheet } = await openRice();
    await userEvent.click(within(sheet).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Arroz" })));
  });

  it("still returns focus after a Rename sheet when the item's sheet vanished because the list changed", async () => {
    serve(detail());
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    vi.mocked(api.getPantry).mockResolvedValueOnce([RICE, BEANS]).mockResolvedValue([BEANS]);
    await openRice();
    // Behind the open sheet: a refresh that no longer lists Arroz takes its sheet with it.
    fireEvent.click(within(screen.getByText("Feijão").closest("li")!).getByRole("button", { name: /Mark as ran out/, hidden: true }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await userEvent.click(await screen.findByRole("button", { name: "Feijão" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Rename" }));
    await screen.findByRole("dialog", { name: "Edit item" });
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Feijão" })));
  });

  it("has no axe violations in pt-BR and English", async () => {
    serve(detail());
    for (const locale of ["pt-BR", "en"] as const) {
      const { sheet, unmount } = await openRice(locale);
      await within(sheet).findByRole("img");
      const { violations } = await axe.run(sheet, { rules: { "color-contrast": { enabled: false }, region: { enabled: false } } });
      expect(violations.map((v) => v.id)).toEqual([]);
      unmount();
    }
  });
});

describe("the run-out day", () => {
  // The shared PRICES are in 2030, ahead of the real clock, so these use purchases in 2020.
  const PAST = [price("2020-01-02", 2790, "Bom Preço"), price("2019-12-01", 2400, "Atacadão")];
  const dateField = (sheet: HTMLElement) => within(sheet).getByLabelText("Date it ran out") as HTMLInputElement;
  const ranOut = { ...RICE, state: "ran_out" as const, ranOutOn: "2020-01-08" };

  it("sends the chosen day from \"Another day\" and bounds the field after the last purchase", async () => {
    serve(detail({ prices: PAST }));
    const { sheet } = await openRice();
    await userEvent.click(await within(sheet).findByRole("button", { name: "Another day" }));
    expect(dateField(sheet).min).toBe("2020-01-03");
    fireEvent.change(dateField(sheet), { target: { value: "2020-01-05" } });
    await userEvent.click(within(sheet).getByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(api.markRanOut).toHaveBeenCalledWith("p1", "2020-01-05"));
  });

  it("shows the date of a run-out and \"Change\" sends changeRanOutDate", async () => {
    vi.mocked(api.getPantry).mockResolvedValue([ranOut]);
    serve(detail({ item: ranOut, prices: PAST }));
    const { sheet } = await openRice();
    expect(within(sheet).getByText("Ran out on Jan 8")).toBeTruthy();
    await userEvent.click(await within(sheet).findByRole("button", { name: "Change the date it ran out" }));
    expect(dateField(sheet).value).toBe("2020-01-08");
    fireEvent.change(dateField(sheet), { target: { value: "2020-01-06" } });
    await userEvent.click(within(sheet).getByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(api.changeRanOutDate).toHaveBeenCalledWith("p1", "2020-01-06"));
  });

  it("shows neither the date nor Change for an item in stock", async () => {
    serve(detail({ prices: PAST }));
    const { sheet } = await openRice();
    await within(sheet).findByRole("button", { name: "Another day" });
    expect(within(sheet).queryByText(/Ran out on/)).toBeNull();
    expect(within(sheet).queryByRole("button", { name: "Change the date it ran out" })).toBeNull();
  });

  it("offers no day picker until the detail is read", async () => {
    vi.mocked(api.getItem).mockReturnValue(new Promise(() => {}));
    const { sheet } = await openRice();
    expect(within(sheet).getByRole("button", { name: "Ran out" })).toBeTruthy();
    expect(within(sheet).queryByRole("button", { name: "Another day" })).toBeNull();
  });

  it("offers no other day for an item bought today", async () => {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
    serve(detail({ prices: [price(today, 100, "Bom Preço")] }));
    const { sheet } = await openRice();
    await within(sheet).findByText("Last price");
    expect(within(sheet).getByRole("button", { name: "Ran out" })).toBeTruthy();
    expect(within(sheet).queryByRole("button", { name: "Another day" })).toBeNull();
  });

  it("checks the day before the write", async () => {
    serve(detail({ prices: PAST }));
    const { sheet } = await openRice();
    await userEvent.click(await within(sheet).findByRole("button", { name: "Another day" }));
    fireEvent.change(dateField(sheet), { target: { value: "2020-01-02" } });
    await userEvent.click(within(sheet).getByRole("button", { name: "Confirm" }));
    expect(await within(sheet).findByText("It must be after the last purchase.")).toBeTruthy();
    expect(api.markRanOut).not.toHaveBeenCalled();
  });

  it("shows the API's field error, keeps the form open and the typed day", async () => {
    vi.mocked(api.markRanOut).mockResolvedValue({ kind: "fields", fields: { on: "before_purchase" } });
    serve(detail({ prices: PAST }));
    const { sheet } = await openRice();
    await userEvent.click(await within(sheet).findByRole("button", { name: "Another day" }));
    fireEvent.change(dateField(sheet), { target: { value: "2020-01-05" } });
    await userEvent.click(within(sheet).getByRole("button", { name: "Confirm" }));
    expect(await within(sheet).findByText("It must be after the last purchase.")).toBeTruthy();
    expect(dateField(sheet).value).toBe("2020-01-05");
  });

  it("closes the form on a 409 and reads the Pantry again", async () => {
    vi.mocked(api.changeRanOutDate).mockResolvedValue({ kind: "not-ran-out" });
    vi.mocked(api.getPantry).mockResolvedValue([ranOut]);
    serve(detail({ item: ranOut, prices: PAST }));
    const { sheet } = await openRice();
    await userEvent.click(await within(sheet).findByRole("button", { name: "Change the date it ran out" }));
    const reads = vi.mocked(api.getPantry).mock.calls.length;
    await userEvent.click(within(sheet).getByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(within(sheet).queryByLabelText("Date it ran out")).toBeNull());
    await waitFor(() => expect(vi.mocked(api.getPantry).mock.calls.length).toBeGreaterThan(reads));
  });

  it("shows the failure inside the form and keeps the typed day when the write fails", async () => {
    vi.mocked(api.markRanOut).mockResolvedValue({ kind: "error" });
    serve(detail({ prices: PAST }));
    const { sheet } = await openRice();
    await userEvent.click(await within(sheet).findByRole("button", { name: "Another day" }));
    fireEvent.change(dateField(sheet), { target: { value: "2020-01-05" } });
    await userEvent.click(within(sheet).getByRole("button", { name: "Confirm" }));
    expect(await within(sheet).findByText(/We could not save/)).toBeTruthy();
    expect(dateField(sheet).value).toBe("2020-01-05");
  });

  it("closes the form and reads the Pantry and the item again after a write", async () => {
    serve(detail({ prices: PAST }));
    const { sheet } = await openRice();
    await userEvent.click(await within(sheet).findByRole("button", { name: "Another day" }));
    const pantryReads = vi.mocked(api.getPantry).mock.calls.length;
    const itemReads = vi.mocked(api.getItem).mock.calls.length;
    await userEvent.click(within(sheet).getByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(within(sheet).queryByLabelText("Date it ran out")).toBeNull());
    await waitFor(() => expect(vi.mocked(api.getPantry).mock.calls.length).toBeGreaterThan(pantryReads));
    await waitFor(() => expect(vi.mocked(api.getItem).mock.calls.length).toBeGreaterThan(itemReads));
  });

  it("leaves the field unbounded below for an item never bought", async () => {
    serve(detail({ prices: [] }));
    const { sheet } = await openRice();
    await userEvent.click(await within(sheet).findByRole("button", { name: "Another day" }));
    expect(dateField(sheet).min).toBe("");
    expect(within(sheet).getByText("Up to today")).toBeTruthy();
  });

  it("returns focus to \"Another day\" after Cancel", async () => {
    serve(detail({ prices: PAST }));
    const { sheet } = await openRice();
    await userEvent.click(await within(sheet).findByRole("button", { name: "Another day" }));
    await userEvent.click(within(sheet).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(document.activeElement).toBe(within(sheet).getByRole("button", { name: "Another day" })));
  });

  it("moves focus to \"Change\" once a write turns the item into a run-out", async () => {
    serve(detail({ prices: PAST }));
    const { sheet } = await openRice();
    await userEvent.click(await within(sheet).findByRole("button", { name: "Another day" }));
    vi.mocked(api.getPantry).mockResolvedValue([ranOut]);
    await userEvent.click(within(sheet).getByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(document.activeElement).toBe(within(sheet).getByRole("button", { name: "Change the date it ran out" })));
  });

  it("says it in pt-BR", async () => {
    serve(detail({ prices: PAST }));
    const { sheet } = await openRice("pt-BR");
    await userEvent.click(await within(sheet).findByRole("button", { name: "Foi outro dia" }));
    expect(within(sheet).getByLabelText("Data em que acabou")).toBeTruthy();
    expect(within(sheet).getByText(/^Entre 3 de jan.* e hoje$/i)).toBeTruthy();
  });
});
