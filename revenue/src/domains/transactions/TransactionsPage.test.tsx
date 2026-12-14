import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HideValuesProvider } from "../../shared/HideValues";
import { renderApp } from "../../testing";
import { addMonths, monthLabel, saoPauloDay } from "../../shared/month/month";
import { getMonth, patchTransaction, type PatchResult, type Transaction } from "./api";
import { TransactionsPage } from "./TransactionsPage";

vi.mock("./api", async (original) => ({ ...(await original<typeof import("./api")>()), getMonth: vi.fn(), patchTransaction: vi.fn() }));

const tx = (over: Partial<Transaction>): Transaction => ({
  id: "t1", postedOn: "2026-01-05", countsOn: "2026-01-05", description: "Mercado Boa Compra", sourceId: "s1", sourceName: "Nubank", amountCents: -15000,
  type: "expense", spendingCategory: "groceries", installment: null, note: null, ...over,
});
const MERCADO = tx({});
const SALARIO = tx({ id: "t2", description: "Salário", amountCents: 500000, type: "income", spendingCategory: null });
const LONG = tx({ id: "t3", description: "COMPRA NO CARTAO LOJA EXTREMAMENTE LONGA DESCRICAO ".repeat(3).trim(), type: "expense", spendingCategory: null });
// jsdom has no layout, so it cannot check contrast (Bedrock's tokens.test.ts does); the page is not a whole document, so no landmarks.
const AXE = { rules: { "color-contrast": { enabled: false }, region: { enabled: false } } };
const PATH = "/transactions?month=2026-01";

const width = (desktop: boolean) => vi.stubGlobal("matchMedia", () => ({ matches: desktop, addEventListener() {}, removeEventListener() {} }));
const month = (transactions: Transaction[]) => vi.mocked(getMonth).mockResolvedValue({ month: "2026-01", transactions });
const thisMonth = () => saoPauloDay(new Date()).slice(0, 7);
const patch = vi.mocked(patchTransaction);

beforeEach(() => {
  localStorage.clear();
  vi.mocked(getMonth).mockReset();
  patch.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

const open = (options: Parameters<typeof renderApp>[1] = {}) => renderApp(<HideValuesProvider><TransactionsPage /></HideValuesProvider>, { path: PATH, locale: "en", ...options });

describe("layout", () => {
  it("is a table on a desktop width, with the whole long description", async () => {
    width(true);
    month([MERCADO, LONG]);
    open();
    const table = await screen.findByRole("table", { name: "Transactions of January 2026" });
    expect(within(table).getByRole("button", { name: LONG.description })).toBeTruthy();
    expect(within(table).getByRole("button", { name: "Mercado Boa Compra" })).toBeTruthy();
  });

  it("groups the table's rows under a heading per day, newest first", async () => {
    width(true);
    month([MERCADO, tx({ id: "t9", description: "Padaria", postedOn: "2026-01-09" })]);
    open();
    const table = await screen.findByRole("table");
    const days = within(table).getAllByRole("rowheader").map((h) => h.textContent);
    expect(days).toEqual(["Jan 9", "Jan 5"]);
  });

  it("is a list per day on a phone width, with chips instead of the segment", async () => {
    width(false);
    month([MERCADO, SALARIO]);
    open();
    const list = await screen.findByRole("list", { name: "Transactions of January 2026, Jan 5" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByRole("radio", { name: "Income" })).toBeNull();
    expect(screen.getByRole("button", { name: "Income" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Totals of the month" })).toBeNull();
  });

  it("names an Expense's category on a phone row in place of its type, keeping refund and installment, and the type of the others", async () => {
    width(false);
    month([
      MERCADO,
      tx({ id: "t4", description: "Loja", amountCents: 900, installment: { number: 2, total: 3 } }),
      SALARIO,
    ]);
    open();
    const row = async (name: RegExp) => (await screen.findByRole("button", { name })).textContent;
    expect(await row(/^Mercado Boa Compra/)).toMatch(/^Mercado Boa CompraGroceries · Nubank[^ ]/);
    expect(await row(/^Loja/)).toContain("Groceries · Nubank · refund · installment 2 of 3");
    expect(await row(/^Salário/)).toContain("Nubank · Income");
  });

  it("keeps the phone's search and Filters button one height, and the chips in a strip that scrolls", async () => {
    width(false);
    month([MERCADO, SALARIO]);
    open();
    const search = await screen.findByRole("searchbox");
    const filters = screen.getByRole("button", { name: "Filters" });
    // Layout is not measurable in jsdom: both take their 48px phone height from Bedrock, and the button is square.
    expect(filters.className).toContain("max-tablet:w-control-lg");
    expect(filters.className).toContain("pointer-coarse:w-control-lg");
    expect(search.closest("div")?.parentElement?.className).toContain("flex-1");
    const group = screen.getByRole("group", { name: "Type" });
    expect(group.className).toContain("overflow-x-auto");
    expect(group.className).toContain("flex-nowrap");
    const chips = within(group).getAllByRole("button");
    expect(chips).toHaveLength(4);
    chips.forEach((chip) => expect(chip.getAttribute("aria-pressed")).not.toBeNull());
  });

  it("says the month, its Transactions and its Sources in the header", async () => {
    width(true);
    month([MERCADO, SALARIO]);
    open();
    expect(await screen.findByText("January 2026 · 2 transactions from 1 source")).toBeTruthy();
  });
});

describe("a Source and a posted-day range in the URL", () => {
  const ITAU = tx({ id: "t4", description: "Padaria Itaú", sourceId: "s2", sourceName: "Itaú" });

  it("lists only the Source's rows from ?source=, and Clear all brings the rest back", async () => {
    width(true);
    month([MERCADO, ITAU, SALARIO]);
    open({ path: `${PATH}&source=s2` });
    await screen.findByText("Padaria Itaú");
    expect(screen.queryByText("Mercado Boa Compra")).toBeNull();
    expect(screen.getByText("1 of 3 transactions")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Clear all" }));
    expect(screen.getByText("Mercado Boa Compra")).toBeTruthy();
    expect(screen.getByText("3 of 3 transactions")).toBeTruthy();
  });

  it("lists the rows posted in [from, to), also those counting in the next months, and Clear all drops the range and the next months", async () => {
    width(true);
    const early = tx({ id: "t5", description: "Antes", postedOn: "2025-12-31", countsOn: "2026-01-05" });
    const later = tx({ id: "t6", description: "Fatura de fevereiro", postedOn: "2026-01-08", countsOn: "2026-02-05" });
    const past = tx({ id: "t7", description: "Depois", postedOn: "2026-01-10", countsOn: "2026-02-05" });
    vi.mocked(getMonth).mockImplementation(async (m) => ({ month: m, transactions: m === "2026-01" ? [MERCADO, early] : m === "2026-02" ? [later, past, ITAU] : [] }));
    open({ path: `${PATH}&source=s1&from=2026-01-01&to=2026-01-10` });
    await screen.findByText("Fatura de fevereiro");
    expect(screen.getByText("Mercado Boa Compra")).toBeTruthy();
    for (const hidden of ["Antes", "Depois", "Padaria Itaú"]) expect(screen.queryByText(hidden)).toBeNull();
    expect(screen.getByText("2 of 5 transactions")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Clear all" }));
    expect(screen.getByText("Antes")).toBeTruthy();
    expect(screen.queryByText("Depois")).toBeNull();
  });

  it("opens the edit Sheet from a row that counts in a later month", async () => {
    width(true);
    const later = tx({ id: "t6", description: "Fatura de fevereiro", postedOn: "2026-01-08", countsOn: "2026-02-05" });
    vi.mocked(getMonth).mockImplementation(async (m) => ({ month: m, transactions: m === "2026-01" ? [MERCADO] : m === "2026-02" ? [later] : [] }));
    open({ path: `${PATH}&source=s1&from=2026-01-01&to=2026-01-10` });
    const dialog = await editRow("Fatura de fevereiro");
    expect(within(dialog).getByText(/Fatura de fevereiro/)).toBeTruthy();
  });

  it("shows the error, not a shorter list, when a later month cannot be read", async () => {
    width(true);
    vi.mocked(getMonth).mockImplementation(async (m) => {
      if (m === "2026-02") throw new Error("down");
      return { month: m, transactions: [MERCADO] };
    });
    open({ path: `${PATH}&source=s1&from=2026-01-01&to=2026-01-10` });
    expect(await screen.findByRole("button", { name: "Try again" })).toBeTruthy();
    expect(screen.queryByText("Mercado Boa Compra")).toBeNull();
  });

  it("reads only the month without a range", async () => {
    width(true);
    month([MERCADO]);
    open({ path: `${PATH}&source=s1` });
    await screen.findByText("Mercado Boa Compra");
    expect(vi.mocked(getMonth).mock.calls.map(([m]) => m)).toEqual(["2026-01"]);
  });
});

describe("month", () => {
  it("reads the month chosen in the header select", async () => {
    width(true);
    month([MERCADO]);
    open({ path: "/transactions" });
    await screen.findByText("Mercado Boa Compra");
    const previous = addMonths(thisMonth(), -1);
    await userEvent.click(screen.getByRole("combobox", { name: "Month" }));
    await userEvent.click(await screen.findByRole("option", { name: monthLabel(previous, "en") }));
    await waitFor(() => expect(vi.mocked(getMonth)).toHaveBeenCalledWith(previous));
  });
});

describe("totals", () => {
  const REFUND = tx({ id: "t4", description: "Estorno", amountCents: 2000 });
  const NOCAT = tx({ id: "t5", description: "PIX misterioso", amountCents: -5000, spendingCategory: null });

  it("shows the month's Spent, Income and uncategorised count, whatever the filter", async () => {
    width(true);
    month([MERCADO, SALARIO, REFUND, NOCAT]);
    open();
    const totals = await screen.findByRole("region", { name: "Totals of the month" });
    expect(within(totals).getByText(/R\$\s?180\.00/)).toBeTruthy();
    expect(within(totals).getByText(/\+R\$\s?5,000\.00/)).toBeTruthy();
    expect(within(totals).getByText("1")).toBeTruthy();
    await userEvent.click(screen.getByRole("radio", { name: "Income" }));
    expect(within(totals).getByText(/R\$\s?180\.00/)).toBeTruthy();
  });

  it("filters to uncategorised Expenses from Review", async () => {
    width(true);
    month([MERCADO, SALARIO, NOCAT]);
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Review" }));
    expect(screen.queryByRole("button", { name: "Mercado Boa Compra" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Salário" })).toBeNull();
    expect(screen.getByRole("button", { name: "PIX misterioso" })).toBeTruthy();
    expect(screen.getByText("1 of 3 transactions")).toBeTruthy();
  });

  it("drops Review when the desktop type segment is picked", async () => {
    width(true);
    month([MERCADO, SALARIO, NOCAT]);
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Review" }));
    await userEvent.click(screen.getByRole("radio", { name: "Income" }));
    expect(screen.getByRole("button", { name: "Salário" })).toBeTruthy();
  });

  it("filters to them from the phone's chip", async () => {
    width(false);
    month([MERCADO, NOCAT]);
    open();
    await userEvent.click(await screen.findByRole("button", { name: "No category · 1" }));
    expect(screen.queryByText("Mercado Boa Compra")).toBeNull();
    expect(screen.getByText("PIX misterioso")).toBeTruthy();
  });

  it("drops a type filter when the phone's chip turns on", async () => {
    width(false);
    month([MERCADO, SALARIO, NOCAT]);
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Income" }));
    await userEvent.click(screen.getByRole("button", { name: "No category · 1" }));
    expect(screen.getByText("PIX misterioso")).toBeTruthy();
  });
});

describe("hide values", () => {
  it("masks the amounts in the table, the totals and the sheet", async () => {
    width(true);
    month([MERCADO, SALARIO]);
    open();
    await screen.findByText("Salário");
    expect(screen.getAllByText(/5,000\.00/).length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole("button", { name: "Hide values" }));
    expect(screen.queryByText(/5,000\.00/)).toBeNull();
    expect(screen.queryByText(/150\.00/)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Mercado Boa Compra" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getAllByText("hidden value").length).toBeGreaterThan(0);
    expect(within(dialog).queryByText(/150\.00/)).toBeNull();
  });
});

describe("states", () => {
  it("says an empty month calmly", async () => {
    width(false);
    month([]);
    open({ locale: "pt-BR" });
    expect(await screen.findByText("Nada por aqui neste mês")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows an error with a way to retry", async () => {
    width(false);
    vi.mocked(getMonth).mockRejectedValueOnce(new Error("down"));
    open();
    month([MERCADO]);
    await userEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Mercado Boa Compra")).toBeTruthy();
  });

  it("filters by the segment and Clear all resets it", async () => {
    width(true);
    month([MERCADO, SALARIO]);
    open();
    await screen.findByText("Salário");
    await userEvent.click(screen.getByRole("radio", { name: "Income" }));
    expect(screen.queryByText("Mercado Boa Compra")).toBeNull();
    expect(screen.getByText("1 of 2 transactions")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Clear all" }));
    expect(screen.getByText("Mercado Boa Compra")).toBeTruthy();
    expect(screen.getByText("2 of 2 transactions")).toBeTruthy();
  });

  it("keeps the Transfer and Saving filters in the filters sheet, and the no-results state offers Clear all", async () => {
    width(true);
    month([MERCADO, SALARIO]);
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Filters" }));
    await userEvent.click(screen.getByRole("combobox", { name: "Type" }));
    await userEvent.click(await screen.findByRole("option", { name: "Transfer" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Close" }));
    expect(await screen.findByText("No transactions match this filter")).toBeTruthy();
    const clear = screen.getAllByRole("button", { name: "Clear all" });
    await userEvent.click(clear[clear.length - 1]!);
    expect(await screen.findByText("Salário")).toBeTruthy();
  });

  it("searches the description, ignoring accents, and the amount", async () => {
    width(true);
    month([MERCADO, SALARIO]);
    open();
    await screen.findByText("Salário");
    const search = screen.getByRole("searchbox", { name: "Search transactions" });
    await userEvent.type(search, "salario");
    expect(screen.queryByText("Mercado Boa Compra")).toBeNull();
    expect(screen.getByText("Salário")).toBeTruthy();
    await userEvent.clear(search);
    await userEvent.type(search, "150,00");
    expect(screen.queryByText("Salário")).toBeNull();
    expect(screen.getByText("Mercado Boa Compra")).toBeTruthy();
  });

  it("offers Clear all when a search finds nothing", async () => {
    width(false);
    month([MERCADO]);
    open();
    await userEvent.type(await screen.findByRole("searchbox", { name: "Search transactions" }), "zzz");
    expect(await screen.findByText("No transactions match this filter")).toBeTruthy();
    const clear = screen.getAllByRole("button", { name: "Clear all" });
    await userEvent.click(clear[clear.length - 1]!);
    expect(screen.getByText("Mercado Boa Compra")).toBeTruthy();
  });
});

const editRow = async (name: string) => {
  await userEvent.click(await screen.findByRole("button", { name: new RegExp(name) }));
  return screen.findByRole("dialog");
};
const choose = async (dialog: HTMLElement, field: string, option: string) => {
  await userEvent.click(within(dialog).getByRole("combobox", { name: field }));
  await userEvent.click(await screen.findByRole("option", { name: option }));
};
const rowOf = (name: string) => screen.getByRole("button", { name, hidden: true }).closest("tr")!;
const TRANSFER = tx({ id: "t6", description: "Pix para a Ana", type: "transfer", spendingCategory: null, amountCents: -3000 });

describe("editing", () => {
  it("shows the detail in the side panel, without the use-for-next-purchases switch or a Save button", async () => {
    width(true);
    month([MERCADO]);
    open();
    const dialog = await editRow("Mercado");
    expect(within(dialog).getByText("Nubank · Jan 5")).toBeTruthy();
    expect(within(dialog).getByText(/150\.00/)).toBeTruthy();
    expect(within(dialog).queryByRole("switch")).toBeNull();
    expect(within(dialog).queryByRole("button", { name: "Save" })).toBeNull();
    expect(within(dialog).getByText("Changes here apply at once. A notice with Undo appears below.")).toBeTruthy();
  });

  it("offers all four types, and a Category that is disabled with a dash and its hint on a non-Expense", async () => {
    width(true);
    month([MERCADO, SALARIO]);
    open();
    let dialog = await editRow("Mercado");
    expect((within(dialog).getByRole("combobox", { name: "Spending Category" }) as HTMLButtonElement).disabled).toBe(false);
    await userEvent.click(within(dialog).getByRole("combobox", { name: "Type" }));
    const options = (await screen.findAllByRole("option")).map((o) => o.textContent);
    expect(options).toEqual(["Income", "Expense", "Transfer", "Saving"]);
    await userEvent.keyboard("{Escape}");
    await userEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    dialog = await editRow("Salário");
    const category = within(dialog).getByRole("combobox", { name: "Spending Category" }) as HTMLButtonElement;
    expect(category.disabled).toBe(true);
    expect(category.textContent).toContain("—");
    expect(within(dialog).getByText("Transfers and Savings stay out of the month's spending")).toBeTruthy();
  });

  it("sends the type the moment it is chosen, with no Save, and the row follows before the API answers", async () => {
    width(true);
    month([MERCADO]);
    let answer!: (r: PatchResult) => void;
    patch.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    open();
    const dialog = await editRow("Mercado");
    await choose(dialog, "Type", "Transfer");
    expect(patch).toHaveBeenCalledWith("t1", { type: "transfer" });
    await waitFor(() => expect(within(rowOf("Mercado Boa Compra")).getByText("Transfer")).toBeTruthy());
    const saved = { ...MERCADO, type: "transfer" as const, spendingCategory: null };
    month([saved]);
    answer({ kind: "ok", transaction: saved });
    expect(await screen.findByText("Type changed")).toBeTruthy();
    expect(within(rowOf("Mercado Boa Compra")).getByText("Transfer")).toBeTruthy();
    expect(screen.queryAllByRole("alert").filter((a) => a.textContent?.includes("We could not save"))).toHaveLength(0);
  });

  it("changes the category at once, shows a Toast, and Undo sends the old one back", async () => {
    width(true);
    month([MERCADO]);
    let answer!: (r: PatchResult) => void;
    patch.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    open();
    const dialog = await editRow("Mercado");
    await choose(dialog, "Spending Category", "Pets");
    expect(patch).toHaveBeenCalledWith("t1", { spendingCategory: "pets" });
    // The tag changes before the PATCH answers.
    await waitFor(() => expect(within(rowOf("Mercado Boa Compra")).getByText("Pets")).toBeTruthy());
    answer({ kind: "ok", transaction: { ...MERCADO, spendingCategory: "pets" } });
    const undo = await screen.findByRole("button", { name: "Undo" });
    patch.mockResolvedValueOnce({ kind: "ok", transaction: MERCADO });
    await userEvent.click(undo);
    expect(patch).toHaveBeenLastCalledWith("t1", { spendingCategory: "groceries" });
    await waitFor(() => expect(within(rowOf("Mercado Boa Compra")).getByText("Groceries")).toBeTruthy());
    expect(within(rowOf("Mercado Boa Compra")).queryByText("Pets")).toBeNull();
  });

  it("undoes Expense to Transfer with one PATCH that restores the type and the category", async () => {
    width(true);
    month([MERCADO]);
    patch.mockResolvedValueOnce({ kind: "ok", transaction: { ...MERCADO, type: "transfer", spendingCategory: null } });
    open();
    const dialog = await editRow("Mercado");
    await choose(dialog, "Type", "Transfer");
    patch.mockResolvedValueOnce({ kind: "ok", transaction: MERCADO });
    await userEvent.click(await screen.findByRole("button", { name: "Undo" }));
    expect(patch).toHaveBeenCalledTimes(2);
    expect(patch).toHaveBeenLastCalledWith("t1", { type: "expense", spendingCategory: "groceries" });
  });

  it("restores the row and says so inside the panel when the API refuses, and disables the controls while a write is in flight", async () => {
    width(true);
    month([MERCADO]);
    let answer!: (r: PatchResult) => void;
    patch.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    open();
    const dialog = await editRow("Mercado");
    await choose(dialog, "Type", "Transfer");
    await waitFor(() => expect((within(dialog).getByRole("combobox", { name: "Type" }) as HTMLButtonElement).disabled).toBe(true));
    expect((within(dialog).getByRole("combobox", { name: "Spending Category" }) as HTMLButtonElement).disabled).toBe(true);
    expect((within(dialog).getByRole("button", { name: "Edit note" }) as HTMLButtonElement).disabled).toBe(true);
    answer({ kind: "error" });
    expect((await within(dialog).findByRole("alert")).textContent).toContain("We could not save");
    expect(within(rowOf("Mercado Boa Compra")).getByText("Expense")).toBeTruthy();
    expect(within(rowOf("Mercado Boa Compra")).queryByText("Transfer")).toBeNull();
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
    expect((within(dialog).getByRole("combobox", { name: "Type" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("says so on the page when a write fails after the panel was closed", async () => {
    width(true);
    month([MERCADO]);
    let answer!: (r: PatchResult) => void;
    patch.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    open();
    const dialog = await editRow("Mercado");
    await choose(dialog, "Type", "Transfer");
    await userEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    answer({ kind: "error" });
    expect((await screen.findByRole("alert")).textContent).toContain("We could not save");
  });

  it("does not show one row's refusal inside another row's panel", async () => {
    width(true);
    month([MERCADO, SALARIO]);
    patch.mockResolvedValue({ kind: "error" });
    open();
    let dialog = await editRow("Mercado");
    await choose(dialog, "Type", "Transfer");
    expect(await within(dialog).findByRole("alert")).toBeTruthy();
    await userEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    dialog = await editRow("Salário");
    expect(within(dialog).queryByRole("alert")).toBeNull();
  });

  it("says so when Undo is refused, and keeps the Toast to try again", async () => {
    width(true);
    month([MERCADO]);
    patch.mockResolvedValueOnce({ kind: "ok", transaction: { ...MERCADO, type: "transfer", spendingCategory: null } });
    open();
    const dialog = await editRow("Mercado");
    await choose(dialog, "Type", "Transfer");
    patch.mockResolvedValueOnce({ kind: "error" });
    await userEvent.click(await screen.findByRole("button", { name: "Undo" }));
    expect((await within(dialog).findByRole("alert")).textContent).toContain("We could not save");
    expect(screen.getByRole("button", { name: "Undo" })).toBeTruthy();
  });

  it("reads the month again once after two writes on different rows, not after each", async () => {
    width(true);
    month([MERCADO, SALARIO]);
    const answers: ((r: PatchResult) => void)[] = [];
    patch.mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
    const { client } = open();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    let dialog = await editRow("Mercado");
    await choose(dialog, "Type", "Saving");
    await userEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    dialog = await editRow("Salário");
    await choose(dialog, "Type", "Transfer");
    expect(answers).toHaveLength(2);
    answers[0]!({ kind: "ok", transaction: { ...MERCADO, type: "saving", spendingCategory: null } });
    await screen.findByText("Type changed");
    expect(invalidate).not.toHaveBeenCalled();
    answers[1]!({ kind: "ok", transaction: { ...SALARIO, type: "transfer" } });
    await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(3));
    expect(invalidate.mock.calls.map((c) => c[0]?.queryKey)).toEqual([["finance", "transactions"], ["finance", "history"], ["finance", "commitments"]]);
  });

  it("says the row is gone, closes the panel and reads the month again when the API cannot find it", async () => {
    width(true);
    month([MERCADO]);
    patch.mockResolvedValue({ kind: "not-found" });
    open();
    const dialog = await editRow("Mercado");
    await choose(dialog, "Type", "Transfer");
    expect((await screen.findByRole("alert")).textContent).toContain("no longer here");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
    await waitFor(() => expect(vi.mocked(getMonth)).toHaveBeenCalledTimes(2));
  });

  it("keeps another row's panel open when an Undo finds its own row gone", async () => {
    width(true);
    month([MERCADO, SALARIO]);
    patch.mockResolvedValueOnce({ kind: "ok", transaction: { ...MERCADO, type: "transfer", spendingCategory: null } });
    open();
    let dialog = await editRow("Mercado");
    await choose(dialog, "Type", "Transfer");
    await screen.findByRole("button", { name: "Undo" });
    // The panel's Close comes before the Toast's.
    await userEvent.click(within(dialog).getAllByRole("button", { name: "Close" })[0]);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    dialog = await editRow("Salário");
    patch.mockResolvedValueOnce({ kind: "not-found" });
    const reads = vi.mocked(getMonth).mock.calls.length;
    await userEvent.click(await within(dialog).findByRole("button", { name: "Undo" }));
    expect(patch).toHaveBeenLastCalledWith("t1", { type: "expense", spendingCategory: "groceries" });
    // The month is read again only on the gone path.
    await waitFor(() => expect(vi.mocked(getMonth)).toHaveBeenCalledTimes(reads + 1));
    expect(within(screen.getByRole("dialog")).getByText("Salário")).toBeTruthy();
  });

  it("gives every phone row its leading icon: an Income's and a Transfer's included", async () => {
    width(false);
    const rows = [MERCADO, SALARIO, TRANSFER, tx({ id: "t7", description: "Reserva", type: "saving", spendingCategory: null })];
    month(rows);
    open();
    await screen.findByText("Salário");
    for (const row of rows) {
      const button = screen.getByRole("button", { name: new RegExp(row.description) });
      expect(button.firstElementChild?.querySelector("svg"), row.type).toBeTruthy();
    }
  });

  it("gives every desktop row its leading icon too", async () => {
    width(true);
    month([SALARIO, TRANSFER]);
    open();
    for (const name of ["Salário", "Pix para a Ana"]) expect(rowOf(name === "Salário" ? await screen.findByRole("button", { name }).then(() => name) : name).querySelector("svg")).toBeTruthy();
  });
});

describe("Note", () => {
  const WITH_NOTE = tx({ note: "Fone Bluetooth" });

  it.each([true, false])("shows the Note under the description, and no line when there is none, desktop %s", async (desktop) => {
    width(desktop);
    month([WITH_NOTE, SALARIO]);
    open();
    expect(await screen.findByText("Fone Bluetooth")).toBeTruthy();
    expect(screen.getAllByText("Fone Bluetooth")).toHaveLength(1);
  });

  it("finds a row by its Note", async () => {
    width(true);
    month([WITH_NOTE, SALARIO]);
    open();
    await userEvent.type(await screen.findByRole("searchbox"), "fone");
    expect(screen.queryByRole("button", { name: "Salário" })).toBeNull();
    expect(screen.getByText("Fone Bluetooth")).toBeTruthy();
  });

  it("shows the Note in the details list, or a dash, with a button to edit it", async () => {
    width(true);
    month([MERCADO, WITH_NOTE && { ...WITH_NOTE, id: "t8", description: "Padaria" }]);
    open();
    let dialog = await editRow("Mercado");
    const row = within(dialog).getByText("Note").closest("div")!;
    expect(row.textContent).toContain("—");
    expect(within(row).getByRole("button", { name: "Edit note" })).toBeTruthy();
    expect(within(dialog).queryByRole("textbox")).toBeNull();
    await userEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    dialog = await editRow("Padaria");
    expect(within(within(dialog).getByText("Note").closest("div")!).getByText("Fone Bluetooth")).toBeTruthy();
  });

  it("opens a field from the pencil, and typing then blurring saves the trimmed Note with a Toast and Undo", async () => {
    width(true);
    month([MERCADO]);
    patch.mockResolvedValueOnce({ kind: "ok", transaction: { ...MERCADO, note: "Fone" } });
    open();
    const dialog = await editRow("Mercado");
    await userEvent.click(within(dialog).getByRole("button", { name: "Edit note" }));
    await userEvent.type(within(dialog).getByRole("textbox", { name: "Note" }), "  Fone ");
    await userEvent.tab();
    expect(patch).toHaveBeenCalledWith("t1", { note: "Fone" });
    expect(await screen.findByText("Note changed")).toBeTruthy();
    expect(within(dialog).queryByRole("textbox")).toBeNull();
    patch.mockResolvedValueOnce({ kind: "ok", transaction: MERCADO });
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(patch).toHaveBeenLastCalledWith("t1", { note: "" });
  });

  it("saves on Enter, and clears a Note with an empty text", async () => {
    width(true);
    month([WITH_NOTE]);
    patch.mockResolvedValue({ kind: "ok", transaction: MERCADO });
    open();
    const dialog = await editRow("Mercado");
    await userEvent.click(within(dialog).getByRole("button", { name: "Edit note" }));
    await userEvent.clear(within(dialog).getByRole("textbox", { name: "Note" }));
    await userEvent.keyboard("{Enter}");
    expect(patch).toHaveBeenCalledTimes(1);
    expect(patch).toHaveBeenCalledWith("t1", { note: "" });
    await waitFor(() => expect(document.activeElement).toBe(within(dialog).getByRole("button", { name: "Edit note" })));
  });

  it("sends nothing when the Note is unchanged", async () => {
    width(true);
    month([WITH_NOTE]);
    open();
    const dialog = await editRow("Mercado");
    await userEvent.click(within(dialog).getByRole("button", { name: "Edit note" }));
    await userEvent.tab();
    expect(patch).not.toHaveBeenCalled();
    expect(within(dialog).queryByRole("textbox")).toBeNull();
  });

  it("cancels on Escape, sending nothing and keeping the panel open", async () => {
    width(true);
    month([MERCADO]);
    open();
    const dialog = await editRow("Mercado");
    await userEvent.click(within(dialog).getByRole("button", { name: "Edit note" }));
    await userEvent.type(within(dialog).getByRole("textbox", { name: "Note" }), "Fone");
    await userEvent.keyboard("{Escape}");
    expect(within(dialog).queryByRole("textbox")).toBeNull();
    expect(screen.getByRole("dialog")).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(within(dialog).getByRole("button", { name: "Edit note" })));
    expect(patch).not.toHaveBeenCalled();
    expect(screen.queryByText("Note changed")).toBeNull();
  });

  it("shows 201 characters as the field's error and sends nothing", async () => {
    width(true);
    month([MERCADO]);
    open();
    const dialog = await editRow("Mercado");
    await userEvent.click(within(dialog).getByRole("button", { name: "Edit note" }));
    await userEvent.click(within(dialog).getByRole("textbox", { name: "Note" }));
    await userEvent.paste("x".repeat(201));
    expect(within(dialog).getByText("A Note can have at most 200 characters.")).toBeTruthy();
    await userEvent.keyboard("{Enter}");
    await userEvent.tab();
    expect(patch).not.toHaveBeenCalled();
    expect(within(dialog).getByRole("textbox", { name: "Note" })).toBeTruthy();
  });

  it("shows the server's too-long answer inside the panel", async () => {
    width(true);
    month([MERCADO]);
    patch.mockResolvedValue({ kind: "note-too-long" });
    open();
    const dialog = await editRow("Mercado");
    await userEvent.click(within(dialog).getByRole("button", { name: "Edit note" }));
    await userEvent.type(within(dialog).getByRole("textbox", { name: "Note" }), "Fone{Enter}");
    expect((await within(dialog).findByRole("alert")).textContent).toContain("at most 200");
    expect((within(dialog).getByRole("textbox", { name: "Note" }) as HTMLInputElement).value).toBe("Fone");
  });

  it("says the Note applies to every installment, only on an installment", async () => {
    width(true);
    month([MERCADO, tx({ id: "t5", description: "Geladeira", installment: { number: 5, total: 12 } })]);
    open();
    let dialog = await editRow("Mercado");
    await userEvent.click(within(dialog).getByRole("button", { name: "Edit note" }));
    expect(within(dialog).queryByText("Applies to every installment.")).toBeNull();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    dialog = await editRow("Geladeira");
    await userEvent.click(within(dialog).getByRole("button", { name: "Edit note" }));
    expect(within(dialog).getByText("Applies to every installment.")).toBeTruthy();
  });
});

describe("accessibility", () => {
  const COMBOS = [["dark", "pt-BR"], ["light", "pt-BR"], ["dark", "en"], ["light", "en"]] as const;
  describe.each(COMBOS)("%s %s", (theme, locale) => {
    it.each([true, false])("screen, desktop %s", async (desktop) => {
      width(desktop);
      month([MERCADO, SALARIO, LONG]);
      open({ theme, locale });
      await screen.findByText("Salário");
      const { violations } = await axe.run(document.body, AXE);
      expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
    });
    it("edit sheet", async () => {
      width(false);
      month([MERCADO]);
      open({ theme, locale });
      await userEvent.click(await screen.findByText("Mercado Boa Compra"));
      await screen.findByRole("dialog");
      const { violations } = await axe.run(document.body, AXE);
      expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
    });
  });
});

describe("Bedrock lists", () => {
  it.each([[false, 1], [true, 0]])("is one Bedrock List holding every day on a phone, none beside the table (desktop %s)", async (desktop, count) => {
    width(desktop);
    month([MERCADO, tx({ id: "t9", description: "Padaria", postedOn: "2026-01-09" })]);
    open();
    await screen.findByText("Padaria");
    expect(document.querySelectorAll("[data-slot=\"list\"]").length).toBe(count);
  });
});
