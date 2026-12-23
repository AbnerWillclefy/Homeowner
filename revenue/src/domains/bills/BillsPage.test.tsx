import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HideValuesProvider } from "../../shared/HideValues";
import { renderApp } from "../../testing";
import * as api from "./api";
import * as sourcesApi from "../sources/api";
import { Shell } from "../../app/Shell";
import type { Bill, BillSuggestion, WriteResult } from "./api";
import { BillsPage } from "./BillsPage";

vi.mock("./api", async (original) => ({
  ...(await original<typeof import("./api")>()),
  getBills: vi.fn(), getBillSuggestions: vi.fn(), saveBill: vi.fn(), deleteBill: vi.fn(), setBillPaid: vi.fn(), dismissBillSuggestion: vi.fn(),
}));
vi.mock("../sources/api", async (original) => ({ ...(await original<typeof import("../sources/api")>()), getSources: vi.fn() }));

const bill = (over: Partial<Bill>): Bill => ({ id: "b1", name: "Aluguel", expectedCents: 320000, dueDay: 5, dueDate: "2030-01-05", paid: false, paidBy: null, paidCents: null, spendingCategory: null, ...over });
const OVERDUE = bill({});
const PENDING = bill({ id: "b2", name: "Internet", expectedCents: 12990, dueDay: 25, dueDate: "2030-01-25" });
const PAID = bill({ id: "b3", name: "Condomínio", expectedCents: 85000, dueDay: 12, dueDate: "2030-01-12", paid: true, paidBy: "hand", paidCents: 85000 });
const BANK = bill({ id: "b4", name: "Luz", expectedCents: 21000, dueDay: 14, dueDate: "2030-01-14", paid: true, paidBy: "bank", paidCents: 21000 });
const LONG = bill({ id: "b5", name: "ASSINATURA ANUAL DO CLUBE DE BENEFÍCIOS COM NOME EXTREMAMENTE LONGO ".repeat(2).trim(), dueDay: 20, dueDate: "2030-01-20" });
const SUGGESTION: BillSuggestion = { merchantKey: "enel", name: "Enel", amountCents: 21480, dueDay: 10 };
// jsdom has no layout, so it cannot check contrast (Bedrock's tokens.test.ts does); the page is not a whole document, so no landmarks.
const AXE = { rules: { "color-contrast": { enabled: false }, region: { enabled: false } } };

const width = (desktop: boolean) => vi.stubGlobal("matchMedia", () => ({ matches: desktop, addEventListener() {}, removeEventListener() {} }));
const NEXT = bill({ id: "n1", name: "Seguro", expectedCents: 45000, dueDay: 3, dueDate: "2030-02-03" });
const serve = (bills: Bill[], extra: { suggestions?: BillSuggestion[] } = {}) => {
  vi.mocked(api.getBills).mockImplementation(async (month) => (month === "2030-02" ? [NEXT] : bills));
  vi.mocked(api.getBillSuggestions).mockResolvedValue(extra.suggestions ?? []);
};
const open = (options: Parameters<typeof renderApp>[1] = {}) => renderApp(<BillsPage />, { path: "/bills", locale: "en", ...options });
const paid = vi.mocked(api.setBillPaid);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2030-01-10T15:00:00Z") });
  localStorage.clear();
  vi.mocked(sourcesApi.getSources).mockReset().mockResolvedValue({ sources: [], items: [], importing: false, lastSyncedAt: null });
  for (const fn of [api.getBills, api.getBillSuggestions, api.saveBill, api.deleteBill, api.setBillPaid, api.dismissBillSuggestion]) vi.mocked(fn).mockReset();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("layout and states", () => {
  it("is a list by due date, with the whole long name", async () => {
    width(true);
    serve([PENDING, LONG, OVERDUE]);
    open();
    const list = await screen.findByRole("list", { name: "Bills to pay of January 2030" });
    // ListRow truncates its title visually; the whole name stays in the row's text and its button's name.
    expect(within(list).getByRole("button", { name: new RegExp(`^${LONG.name.slice(0, 40)}`) }).textContent).toContain(LONG.name);
    const names = within(list).getAllByRole("listitem").map((r) => r.querySelector(".body-strong")!.textContent);
    expect(names[0]).toBe("Aluguel");
    expect(names[2]).toBe("Internet");
  });

  it("draws each bill's own category tile, and Other when it has none", async () => {
    width(true);
    serve([bill({ spendingCategory: "household_bills" }), PENDING]);
    open();
    const rows = within(await screen.findByRole("list", { name: "Bills to pay of January 2030" })).getAllByRole("listitem");
    expect(rows.map((r) => r.querySelector("[class*='bg-cat-']")?.className.match(/bg-cat-[a-z-]+-soft/)?.[0])).toEqual(["bg-cat-household-bills-soft", "bg-cat-other-soft"]);
  });

  it("puts the list on eight columns and the summary and suggestions on four, in one grid", async () => {
    width(true);
    serve([PENDING], { suggestions: [SUGGESTION] });
    open();
    await screen.findByText("Internet");
    const grid = document.querySelector(".desktop\\:grid-cols-12")!;
    expect(grid.children[0]!.className).toContain("desktop:col-span-8");
    expect(grid.children[1]!.className).toContain("desktop:col-span-4");
    expect(within(grid.children[1] as HTMLElement).getByText("Left to pay in January 2030")).toBeTruthy();
    expect(within(grid.children[1] as HTMLElement).getByText("This looks like it repeats")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Bills to pay" })).toBeTruthy();
    expect(screen.getByText(/^January 2030 · 1 bill · R\$129\.90$/)).toBeTruthy();
  });

  it("is the current month with no query", async () => {
    width(false);
    serve([OVERDUE]);
    open();
    await screen.findByText("Aluguel");
    expect(api.getBills).toHaveBeenCalledWith("2030-01");
    expect(screen.getByRole("button", { name: "New bill" })).toBeTruthy();
  });

  it("opens on the month in the address and reads it", async () => {
    width(false);
    serve([OVERDUE]);
    open({ path: "/bills?month=2029-12" });
    await screen.findByText("Aluguel");
    expect(api.getBills).toHaveBeenCalledWith("2029-12");
    expect(screen.getByRole("heading", { level: 2, name: "December 2029" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Month" }).textContent).toContain("December 2029");
  });

  it("says an empty month calmly", async () => {
    width(false);
    serve([]);
    open({ locale: "pt-BR" });
    expect(await screen.findByText("Nenhuma conta neste mês")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows an error with a way to retry", async () => {
    width(false);
    serve([OVERDUE]);
    vi.mocked(api.getBills).mockRejectedValueOnce(new Error("down"));
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Aluguel")).toBeTruthy();
  });
});

describe("the status segment", () => {
  it("filters to pending and to paid, and says when none match", async () => {
    width(true);
    serve([OVERDUE, PENDING, PAID]);
    open();
    await screen.findByText("Condomínio");
    await userEvent.click(screen.getByRole("radio", { name: "Pending" }));
    expect(screen.queryByText("Condomínio")).toBeNull();
    expect(screen.getByText("Aluguel")).toBeTruthy();
    expect(screen.getByText("Internet")).toBeTruthy();
    await userEvent.click(screen.getByRole("radio", { name: "Paid" }));
    expect(screen.getByText("Condomínio")).toBeTruthy();
    expect(screen.queryByText("Internet")).toBeNull();
    await userEvent.click(screen.getByRole("radio", { name: "All" }));
    expect(within(screen.getByRole("list", { name: "Bills to pay of January 2030" })).getAllByRole("listitem")).toHaveLength(3);
  });

  it("says so when no Bill is pending", async () => {
    width(true);
    serve([PAID]);
    open();
    await screen.findByText("Condomínio");
    await userEvent.click(screen.getByRole("radio", { name: "Pending" }));
    expect(screen.getByText("No pending bills")).toBeTruthy();
  });
});

describe("the summary", () => {
  it("totals what is paid against what is left", async () => {
    width(true);
    serve([OVERDUE, PENDING, PAID]);
    open();
    expect(await screen.findByText("Left to pay in January 2030")).toBeTruthy();
    expect(screen.getByText(/2 bills left/)).toBeTruthy();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuetext")).toMatch(/R\$850\.00 paid of R\$4,179\.90/);
  });

  it("marking a Bill paid moves the card and the sidebar badge at once (the badge counts the current month; a past month would leave it unchanged)", async () => {
    width(true);
    serve([OVERDUE, PENDING]);
    paid.mockReturnValue(new Promise(() => {}));
    renderApp(
      <Routes>
        <Route element={<Shell />}>
          <Route path="/bills" element={<BillsPage />} />
        </Route>
      </Routes>,
      { path: "/bills", locale: "en" },
    );
    expect(await screen.findByRole("link", { name: /Bills to pay, 2 to pay/ })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Mark paid: Aluguel" }));
    await waitFor(() => expect(screen.getByRole("link", { name: /Bills to pay, 1 to pay/ })).toBeTruthy());
    expect(screen.getByRole("progressbar").getAttribute("aria-valuetext")).toMatch(/R\$3,200\.00 paid of/);
    expect(screen.getByText(/1 bill left/)).toBeTruthy();
  });
});

describe("the row action", () => {
  it("is one button named with the Bill, beside the row's own button and not inside it", async () => {
    width(true);
    serve([OVERDUE, PENDING]);
    open();
    const list = await screen.findByRole("list", { name: "Bills to pay of January 2030" });
    for (const name of ["Aluguel", "Internet"]) {
      const actions = within(list).getAllByRole("button", { name: `Mark paid: ${name}` });
      expect(actions).toHaveLength(1);
      const rowButton = within(list).getByRole("button", { name: new RegExp(`^${name}`) });
      expect(rowButton.contains(actions[0]!)).toBe(false);
    }
  });

  it("keeps the verb as its name on a phone, with no menu: the row opens the edit, whose Delete asks first", async () => {
    width(false);
    serve([OVERDUE]);
    vi.mocked(api.deleteBill).mockResolvedValue({ kind: "ok" });
    open();
    expect(await screen.findByRole("button", { name: "Mark paid: Aluguel" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^More actions/ })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /^Aluguel/ }));
    const sheet = await screen.findByRole("dialog");
    await userEvent.click(within(sheet).getByRole("button", { name: "Delete bill" }));
    const confirm = await screen.findByRole("alertdialog");
    expect(api.deleteBill).not.toHaveBeenCalled();
    await userEvent.click(within(confirm).getByRole("button", { name: "Delete" }));
    expect(api.deleteBill).toHaveBeenCalledWith("b1");
  });

  it("keeps the menu with Edit and Delete on desktop", async () => {
    width(true);
    serve([OVERDUE]);
    open();
    await userEvent.click(await screen.findByRole("button", { name: "More actions for Aluguel" }));
    expect(await screen.findByRole("menuitem", { name: "Edit" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Delete" })).toBeTruthy();
  });

  it("swaps to Undo once paid, naming the Bill", async () => {
    width(true);
    serve([PENDING]);
    paid.mockReturnValue(new Promise(() => {}));
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Mark paid: Internet" }));
    expect(await screen.findByRole("button", { name: "Undo: Internet goes back to pending" })).toBeTruthy();
  });

  it("moves the Mais tab's count on a phone when a Bill is paid", async () => {
    width(false);
    serve([OVERDUE, PENDING]);
    paid.mockReturnValue(new Promise(() => {}));
    renderApp(
      <Routes>
        <Route element={<Shell />}>
          <Route path="/bills" element={<BillsPage />} />
        </Route>
      </Routes>,
      { path: "/bills", locale: "pt-BR" },
    );
    expect(await screen.findByRole("link", { name: "Mais, 2 para pagar" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Marcar paga: Aluguel" }));
    expect(await screen.findByRole("link", { name: "Mais, 1 para pagar" })).toBeTruthy();
  });
});

describe("next month", () => {
  it("lists next month's Bills, read-only, on the current month", async () => {
    width(true);
    serve([PENDING]);
    open();
    const list = await screen.findByRole("list", { name: "Bills to pay of February 2030" });
    expect(within(list).getByText("Seguro")).toBeTruthy();
    expect(within(list).queryAllByRole("button")).toHaveLength(0);
    expect(api.getBills).toHaveBeenCalledWith("2030-02");
  });

  it("is left out on a past month, without reading it", async () => {
    width(true);
    serve([PENDING]);
    open({ path: "/bills?month=2029-12" });
    await screen.findByText("Internet");
    expect(screen.queryByText("Seguro")).toBeNull();
    expect(api.getBills).not.toHaveBeenCalledWith("2030-01");
  });

  it("is hidden alone when its read fails", async () => {
    width(true);
    serve([PENDING]);
    vi.mocked(api.getBills).mockImplementation(async (month) => { if (month === "2030-02") throw new Error("down"); return [PENDING]; });
    open();
    expect(await screen.findByText("Internet")).toBeTruthy();
    expect(screen.queryByText("Seguro")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("the phone layout", () => {
  const cardOf = (el: HTMLElement) => el.closest("[data-slot='card']")!;

  it("puts next month in its own card on a phone and inside the list's card on desktop", async () => {
    width(false);
    serve([PENDING]);
    const phone = open();
    const list = await screen.findByRole("heading", { level: 2, name: "This month" });
    const next = await screen.findByText("February 2030");
    expect(cardOf(next)).not.toBe(cardOf(list));
    phone.unmount();
    width(true);
    open();
    const list2 = await screen.findByRole("heading", { level: 2, name: "This month" });
    const next2 = await screen.findByText("February 2030");
    expect(cardOf(next2)).toBe(cardOf(list2));
  });

  it("spans the full width with the status filter on a phone only", async () => {
    width(false);
    serve([PENDING]);
    const phone = open();
    expect((await screen.findByRole("radiogroup", { name: "Status" })).className).toContain("w-full");
    phone.unmount();
    width(true);
    open();
    expect((await screen.findByRole("radiogroup", { name: "Status" })).className).not.toContain("w-full");
  });

  it("leaves out the tap hint when the filter shows no bill", async () => {
    width(false);
    serve([PENDING]);
    open();
    await screen.findByText(/^Tap a bill/);
    await userEvent.click(screen.getByRole("radio", { name: "Paid" }));
    expect(screen.queryByText(/^Tap a bill/)).toBeNull();
  });

  it("writes next month's due date under the name on a phone and as a badge on desktop", async () => {
    width(false);
    serve([PENDING]);
    const phone = open();
    const list = await screen.findByRole("list", { name: "Bills to pay of February 2030" });
    expect(within(list).getByText("Due Feb 3")).toBeTruthy();
    phone.unmount();
    width(true);
    open();
    const list2 = await screen.findByRole("list", { name: "Bills to pay of February 2030" });
    expect(within(list2).queryByText("Due Feb 3")).toBeNull();
    expect(within(list2).getByText("Feb 3")).toBeTruthy();
  });

  it("keeps the edit sheet's Save and Delete disabled while the bill's write is pending", async () => {
    width(false);
    serve([PENDING]);
    let answer: (r: WriteResult) => void = () => {};
    paid.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Mark paid: Internet" }));
    await userEvent.click(screen.getByRole("button", { name: /^Internet/ }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("button", { name: "Save" }).hasAttribute("disabled")).toBe(true);
    expect(within(dialog).getByRole("button", { name: "Delete bill" }).hasAttribute("disabled")).toBe(true);
    answer({ kind: "ok" });
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Save" }).hasAttribute("disabled")).toBe(false));
    expect(within(dialog).getByRole("button", { name: "Delete bill" }).hasAttribute("disabled")).toBe(false);
  });

  it("says a tap edits, on a phone only", async () => {
    width(false);
    serve([PENDING]);
    const phone = open();
    expect(await screen.findByText("Tap a bill to edit it, change its due day or delete it.")).toBeTruthy();
    phone.unmount();
    width(true);
    open();
    await screen.findByText("Internet");
    expect(screen.queryByText(/^Tap a bill/)).toBeNull();
  });

  it("masks the row amounts", async () => {
    width(false);
    localStorage.setItem("revenue.hideValues", "1");
    serve([OVERDUE, PENDING]);
    const { container } = renderApp(<HideValuesProvider><BillsPage /></HideValuesProvider>, { path: "/bills", locale: "en" });
    await screen.findByText("Internet");
    expect(container.textContent).not.toMatch(/\d,\d\d/);
    expect(screen.getAllByText("hidden value").length).toBeGreaterThan(1);
  });

  it("has no edit or delete in a past month", async () => {
    width(false);
    serve([OVERDUE]);
    open({ path: "/bills?month=2029-12" });
    await screen.findByText("Aluguel");
    expect(screen.queryByRole("button", { name: /^Aluguel/ })).toBeNull();
  });
});

describe("hide values", () => {
  it("masks the rows, the summary, the next month and the suggestions", async () => {
    width(true);
    localStorage.setItem("revenue.hideValues", "1");
    serve([PENDING, PAID], { suggestions: [SUGGESTION] });
    const { container } = renderApp(<HideValuesProvider><BillsPage /></HideValuesProvider>, { path: "/bills", locale: "en" });
    await screen.findByText("Seguro");
    expect(container.textContent).not.toMatch(/\d,\d\d/);
    expect(screen.getAllByText("hidden value").length).toBeGreaterThan(4);
    expect(screen.getByText("January 2030 · 2 bills")).toBeTruthy();
  });
});

describe("statuses", () => {
  it.each([["pt-BR", ["Atrasada", "Pendente", "Paga"]], ["en", ["Overdue", "Pending", "Paid"]]] as const)("carry text in %s, and only an overdue one is danger", async (locale, words) => {
    width(true);
    // Rows by due date against the fixed today (2030-01-10): the 5th is past, the 25th is ahead, the 12th is paid.
    serve([OVERDUE, PENDING, PAID, BANK]);
    const { container } = open({ locale });
    const list = within(await screen.findByRole("list", { name: /Janu|Janei/ }));
    for (const word of words) expect(list.getAllByText(word).length).toBeGreaterThan(0);
    expect(list.getAllByText(words[2]!)).toHaveLength(2);
    expect(container.textContent).not.toContain("!");
    const badge = (word: string) => list.getAllByText(word)[0]!;
    expect(badge(words[0]!).className).toContain("text-danger");
    expect(badge(words[1]!).className).not.toContain("danger");
    for (const el of list.getAllByText(words[2]!)) expect(el.className).not.toContain("danger");
    // Each badge has an icon as well as its word.
    expect(badge(words[0]!).querySelector("svg")).toBeTruthy();
  });

  it("names the day an overdue Bill was due", async () => {
    width(false);
    serve([OVERDUE]);
    open();
    expect(await screen.findByText(/Was due Jan 5/)).toBeTruthy();
  });

  it("counts today in São Paulo: a Bill due the 10th is not overdue at 02:00 UTC on the 11th", async () => {
    vi.setSystemTime(new Date("2030-01-11T02:00:00Z"));
    width(false);
    serve([bill({ dueDate: "2030-01-10", dueDay: 10 })]);
    open();
    const list = within(await screen.findByRole("list", { name: "Bills to pay of January 2030" }));
    expect(list.getByText("Pending")).toBeTruthy();
    expect(list.queryByText("Overdue")).toBeNull();
  });
});

describe("a past month", () => {
  it("is read-only", async () => {
    width(true);
    serve([OVERDUE, PAID]);
    open({ path: "/bills?month=2029-12" });
    await screen.findByText("Aluguel");
    expect(screen.queryByRole("button", { name: /^Mark paid: |^Undo|More actions/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "New bill" })).toBeNull();
    expect(screen.queryByText("Overdue")).toBeNull();
    expect(screen.queryByText("Seguro")).toBeNull();
  });
});

describe("mark paid and undo", () => {
  const row = (name: string) => screen.getByText(name).closest("li")!;

  it("shows Paid before the API answers, then reads the finance views again", async () => {
    width(true);
    serve([PENDING]);
    let answer!: (r: WriteResult) => void;
    paid.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { client } = open();
    await screen.findByText("Internet");
    const invalidate = vi.spyOn(client, "invalidateQueries");
    await userEvent.click(screen.getByRole("button", { name: /^Mark paid: / }));
    expect(paid).toHaveBeenCalledWith("b2", "2030-01", true);
    await waitFor(() => expect(within(row("Internet")).getByText("Paid")).toBeTruthy());
    expect(within(row("Internet")).getByRole("button", { name: /^Undo/ }).getAttribute("aria-disabled")).toBe("true");
    answer({ kind: "ok" });
    await waitFor(() => expect(invalidate.mock.calls.map((c) => c[0]?.queryKey)).toEqual([["finance", "bills"], ["finance", "commitments"], ["finance", "transactions"]]));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps each row's buttons disabled while its own write is pending", async () => {
    width(true);
    serve([PENDING, LONG]);
    const answers: ((r: WriteResult) => void)[] = [];
    paid.mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
    open();
    await screen.findByText("Internet");
    const buttons = screen.getAllByRole("button", { name: /^Mark paid: / });
    await userEvent.click(buttons[0]);
    await userEvent.click(buttons[1]);
    const undo = () => screen.getAllByRole("button", { name: /^Undo/ });
    await waitFor(() => expect(undo()).toHaveLength(2));
    expect(undo().every((b) => b.getAttribute("aria-disabled") === "true")).toBe(true);
    answers[0]({ kind: "ok" });
    await waitFor(() => expect(screen.getAllByRole("button", { name: /^Mark paid: |^Undo/ }).filter((b) => b.getAttribute("aria-disabled") === "true")).toHaveLength(1));
  });

  it("rolls the row back and says so when the API refuses", async () => {
    width(true);
    serve([PENDING]);
    paid.mockResolvedValue({ kind: "error" });
    open();
    await screen.findByText("Internet");
    await userEvent.click(screen.getByRole("button", { name: /^Mark paid: / }));
    expect((await screen.findByRole("alert")).textContent).toContain("We could not save");
    expect(within(row("Internet")).getByText("Pending")).toBeTruthy();
    expect(within(row("Internet")).getByRole("button", { name: /^Mark paid: / })).toBeTruthy();
  });

  it("undoes a paid mark, and rolls that back too", async () => {
    width(true);
    serve([PAID]);
    paid.mockResolvedValue({ kind: "error" });
    open();
    await screen.findByText("Condomínio");
    await userEvent.click(screen.getByRole("button", { name: /^Undo/ }));
    expect(paid).toHaveBeenCalledWith("b3", "2030-01", false);
    expect((await screen.findByRole("alert")).textContent).toContain("We could not save");
    expect(within(row("Condomínio")).getByText("Paid")).toBeTruthy();
  });

  it("says the Bill is gone and reads the month again when the API cannot find it", async () => {
    width(true);
    serve([PENDING]);
    paid.mockResolvedValue({ kind: "not-found" });
    open();
    await screen.findByText("Internet");
    await userEvent.click(screen.getByRole("button", { name: /^Mark paid: / }));
    expect((await screen.findByRole("alert")).textContent).toContain("no longer here");
    await waitFor(() => expect(vi.mocked(api.getBills).mock.calls.filter(([m]) => m === "2030-01")).toHaveLength(2));
  });

  it("gives a Bill paid by the bank no Undo", async () => {
    width(true);
    serve([BANK]);
    open();
    await screen.findByText("Luz");
    expect(within(row("Luz")).queryByRole("button", { name: /^Undo|^Mark paid: / })).toBeNull();
    expect(within(row("Luz")).getByText(/paid by the bank/)).toBeTruthy();
  });
});

describe("the form", () => {
  const openAdd = async () => {
    await userEvent.click(await screen.findByRole("button", { name: "New bill" }));
    return screen.findByRole("dialog");
  };

  it("checks each field before sending", async () => {
    width(true);
    serve([PENDING]);
    open();
    const dialog = await openAdd();
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(within(dialog).getByText("Give the bill a name.")).toBeTruthy();
    expect(within(dialog).getByText("Enter an amount above zero.")).toBeTruthy();
    expect(within(dialog).getByText("Enter a day from 1 to 31.")).toBeTruthy();
    expect(within(dialog).getByRole("textbox", { name: "Name" }).getAttribute("aria-invalid")).toBe("true");
    expect(api.saveBill).not.toHaveBeenCalled();
  });

  it("sends a new Bill and closes", async () => {
    width(true);
    serve([PENDING]);
    vi.mocked(api.saveBill).mockResolvedValue({ kind: "ok" });
    const { client } = open();
    const dialog = await openAdd();
    await userEvent.type(within(dialog).getByRole("textbox", { name: "Name" }), " Gás ");
    await userEvent.type(within(dialog).getByRole("textbox", { name: "Amount" }), "123,45");
    await userEvent.type(within(dialog).getByRole("spinbutton", { name: "Due day" }), "7");
    const invalidate = vi.spyOn(client, "invalidateQueries");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(api.saveBill).toHaveBeenCalledWith(null, { name: "Gás", expectedCents: 12345, dueDay: 7 });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(invalidate).toHaveBeenCalledTimes(3);
  });

  it("shows the API's field codes beside their fields and stays open", async () => {
    width(true);
    serve([PENDING]);
    vi.mocked(api.saveBill).mockResolvedValue({ kind: "fields", fields: { name: "invalid", dueDay: "invalid", other: "x" } });
    open();
    const dialog = await openAdd();
    await userEvent.type(within(dialog).getByRole("textbox", { name: "Name" }), "Gás");
    await userEvent.type(within(dialog).getByRole("textbox", { name: "Amount" }), "10");
    await userEvent.type(within(dialog).getByRole("spinbutton", { name: "Due day" }), "7");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await within(dialog).findByText("That name will not do. Try another.")).toBeTruthy();
    expect(within(dialog).getByText("Enter a day from 1 to 31.")).toBeTruthy();
    expect(within(dialog).getByRole("textbox", { name: "Amount" }).getAttribute("aria-invalid")).toBeNull();
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("says a failed save and keeps what was typed", async () => {
    width(true);
    serve([PENDING]);
    vi.mocked(api.saveBill).mockResolvedValue({ kind: "error" });
    open();
    const dialog = await openAdd();
    await userEvent.type(within(dialog).getByRole("textbox", { name: "Name" }), "Gás");
    await userEvent.type(within(dialog).getByRole("textbox", { name: "Amount" }), "10");
    await userEvent.type(within(dialog).getByRole("spinbutton", { name: "Due day" }), "7");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect((await within(dialog).findByRole("alert")).textContent).toContain("We could not save");
    expect((within(dialog).getByRole("textbox", { name: "Name" }) as HTMLInputElement).value).toBe("Gás");
  });

  it("edits a Bill with its fields filled in", async () => {
    width(true);
    serve([PENDING]);
    vi.mocked(api.saveBill).mockResolvedValue({ kind: "ok" });
    open();
    await screen.findByText("Internet");
    await userEvent.click(screen.getByRole("button", { name: "More actions for Internet" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Edit" }));
    const dialog = await screen.findByRole("dialog");
    expect((within(dialog).getByRole("textbox", { name: "Name" }) as HTMLInputElement).value).toBe("Internet");
    expect((within(dialog).getByRole("textbox", { name: "Amount" }) as HTMLInputElement).value).toMatch(/129[.,]90/);
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(api.saveBill).toHaveBeenCalledWith("b2", { name: "Internet", expectedCents: 12990, dueDay: 25 });
  });
});

describe("delete", () => {
  it("asks first, then deletes", async () => {
    width(true);
    serve([PENDING]);
    vi.mocked(api.deleteBill).mockResolvedValue({ kind: "ok" });
    open();
    await screen.findByText("Internet");
    await userEvent.click(screen.getByRole("button", { name: "More actions for Internet" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Delete" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(api.deleteBill).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
    expect(api.deleteBill).toHaveBeenCalledWith("b2");
  });

  it("says so when the API refuses", async () => {
    width(true);
    serve([PENDING]);
    vi.mocked(api.deleteBill).mockResolvedValue({ kind: "error" });
    open();
    await screen.findByText("Internet");
    await userEvent.click(screen.getByRole("button", { name: "More actions for Internet" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Delete" }));
    await userEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Delete" }));
    expect((await screen.findByRole("alert")).textContent).toContain("We could not save");
  });
});

describe("suggestions", () => {
  it("add opens the form prefilled, and dismisses the suggestion once saved", async () => {
    width(true);
    serve([PENDING], { suggestions: [SUGGESTION] });
    vi.mocked(api.saveBill).mockResolvedValue({ kind: "ok" });
    vi.mocked(api.dismissBillSuggestion).mockResolvedValue({ kind: "ok" });
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Add Enel as a bill" }));
    const dialog = await screen.findByRole("dialog");
    expect((within(dialog).getByRole("textbox", { name: "Name" }) as HTMLInputElement).value).toBe("Enel");
    expect((within(dialog).getByRole("spinbutton", { name: "Due day" }) as HTMLInputElement).value).toBe("10");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(api.saveBill).toHaveBeenCalledWith(null, { name: "Enel", expectedCents: 21480, dueDay: 10 });
    await waitFor(() => expect(api.dismissBillSuggestion).toHaveBeenCalledWith("enel"));
  });

  it("dismiss hides it at once and brings it back with an error when refused", async () => {
    width(true);
    serve([PENDING], { suggestions: [SUGGESTION] });
    vi.mocked(api.dismissBillSuggestion).mockResolvedValue({ kind: "error" });
    open();
    await userEvent.click(await screen.findByRole("button", { name: /^Dismiss: Enel/ }));
    expect(api.dismissBillSuggestion).toHaveBeenCalledWith("enel");
    expect((await screen.findByRole("alert")).textContent).toContain("Could not dismiss");
    expect(screen.getByText("Enel")).toBeTruthy();
  });

  const MORE: BillSuggestion[] = [SUGGESTION, { merchantKey: "spotify", name: "Spotify", amountCents: 2190, dueDay: 3 }];

  it("on a phone drops the per-row dismiss and offers Dismiss suggestions, which sends one dismissal each", async () => {
    width(false);
    serve([PENDING], { suggestions: MORE });
    vi.mocked(api.dismissBillSuggestion).mockResolvedValue({ kind: "ok" });
    open();
    await screen.findByText("Enel");
    expect(screen.queryByRole("button", { name: /^Dismiss: / })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Dismiss suggestions" }));
    await waitFor(() => expect(api.dismissBillSuggestion).toHaveBeenCalledTimes(2));
    expect(vi.mocked(api.dismissBillSuggestion).mock.calls.map((c) => c[0]).sort()).toEqual(["enel", "spotify"]);
    await waitFor(() => expect(screen.queryByText("Enel")).toBeNull());
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("on a phone keeps the one that failed to dismiss, and says so", async () => {
    width(false);
    serve([PENDING], { suggestions: MORE });
    vi.mocked(api.dismissBillSuggestion).mockImplementation(async (key) => ({ kind: key === "enel" ? "error" : "ok" }));
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Dismiss suggestions" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Could not dismiss");
    expect(screen.getByText("Enel")).toBeTruthy();
    expect(screen.queryByText("Spotify")).toBeNull();
  });

  it("on a phone keeps every suggestion when all the dismissals fail", async () => {
    width(false);
    serve([PENDING], { suggestions: MORE });
    vi.mocked(api.dismissBillSuggestion).mockResolvedValue({ kind: "error" });
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Dismiss suggestions" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Could not dismiss");
    expect(screen.getByText("Enel")).toBeTruthy();
    expect(screen.getByText("Spotify")).toBeTruthy();
  });

  it("on desktop has the per-row dismiss and no Dismiss suggestions", async () => {
    width(true);
    serve([PENDING], { suggestions: MORE });
    open();
    expect(await screen.findByRole("button", { name: /^Dismiss: Enel/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Dismiss suggestions" })).toBeNull();
  });

  it("are not offered in a past month", async () => {
    width(true);
    serve([PENDING], { suggestions: [SUGGESTION] });
    open({ path: "/bills?month=2029-12" });
    await screen.findByText("Internet");
    expect(screen.queryByText("Enel")).toBeNull();
  });
});

describe("accessibility", () => {
  const COMBOS = [["dark", "pt-BR"], ["light", "pt-BR"], ["dark", "en"], ["light", "en"]] as const;
  const violations = async () =>
    (await axe.run(document.body, AXE)).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
  describe.each(COMBOS)("%s %s", (theme, locale) => {
    it.each([true, false])("screen, desktop %s", async (desktop) => {
      width(desktop);
      serve([OVERDUE, PENDING, PAID, BANK, LONG], { suggestions: [SUGGESTION] });
      open({ theme, locale });
      await screen.findByText("Condomínio");
      expect(await violations()).toEqual([]);
    });
    it("form sheet with errors", async () => {
      width(false);
      serve([PENDING]);
      open({ theme, locale });
      await userEvent.click(await screen.findByRole("button", { name: locale === "en" ? "New bill" : "Nova conta" }));
      await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: locale === "en" ? "Save" : "Salvar" }));
      expect(await violations()).toEqual([]);
    });
    it("delete dialog", async () => {
      width(true);
      serve([PENDING]);
      open({ theme, locale });
      await screen.findByText("Internet");
      await userEvent.click(screen.getByRole("button", { name: locale === "en" ? "More actions for Internet" : "Mais ações de Internet" }));
      await userEvent.click(await screen.findByRole("menuitem", { name: locale === "en" ? "Delete" : "Excluir" }));
      await screen.findByRole("alertdialog");
      expect(await violations()).toEqual([]);
    });
  });
});
