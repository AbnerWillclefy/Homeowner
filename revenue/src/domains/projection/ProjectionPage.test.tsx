import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HideValuesProvider } from "../../shared/HideValues";
import { renderApp } from "../../testing";
import * as api from "../overview/api/api";
import type { CommitmentMonth, Commitments } from "../overview/api/api";
import { ProjectionPage } from "./ProjectionPage";

vi.mock("../overview/api/api", async (original) => ({ ...(await original<typeof import("../overview/api/api")>()), getCommitments: vi.fn() }));

const usd = (cents: number) => `${cents < 0 ? "-" : ""}R$${(Math.abs(cents) / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}`;

// Month n starts at 6,000 with 5,000 of income expected; the plan ends at 10,000 + n * 10 and the pace at 8,800 + n * 19 (pace end - pace Leftover = end - Leftover, as the API keeps it).
// Only January, the current month, has the bridge: Leftover 1,201 + due later 1,400 + carried in 7,409 = 10,010; at pace 10 + 1,400 + 7,409 = 8,819.
const month = (n: number, change: Partial<CommitmentMonth> = {}): CommitmentMonth => ({
  month: `2030-${String(n).padStart(2, "0")}`,
  installments: [], cards: [{ sourceId: "s1", name: "Nubank", amountCents: 100000, billDaysKnown: true }],
  otherBills: [{ id: "b1", name: "Aluguel", cents: 200000, paid: false }], otherInstallmentsCents: 0,
  planned: [], plannedCents: 30000, pacePlannedCents: 150000, savingCents: 50000,
  totalCents: 380000, leftoverCents: 120000 + n * 100, paceLeftoverCents: n * 1000,
  startBalanceCents: 600000, incomeCents: 500000, incomeReceived: false, endBalanceCents: 1000000 + n * 1000, paceEndBalanceCents: 880000 + n * 1900,
  ...(n === 1 ? { cardBillsDueLaterCents: 140000 } : {}), ...change,
});
const MONTHS = Array.from({ length: 12 }, (_, i) => month(i + 1));
const LIMITS = [
  { category: "eating_out", limitCents: 80000, usualCents: 200000 },
  { category: "groceries", limitCents: 150000, usualCents: 140000 },
  { category: "transport", limitCents: 30000, usualCents: 0 },
];
const DATA: Commitments = { monthlyIncomeCents: 500000, limits: LIMITS, months: MONTHS };
const OVER: Commitments = { ...DATA, months: MONTHS.map((m, i) => (i === 2 ? { ...m, endBalanceCents: -50000, paceEndBalanceCents: -90000 } : m)) };
const NO_INCOME: Commitments = { monthlyIncomeCents: null, limits: [], months: MONTHS.map(({ leftoverCents, paceLeftoverCents, pacePlannedCents, startBalanceCents, incomeCents, incomeReceived, endBalanceCents, paceEndBalanceCents, cardBillsDueLaterCents, ...m }) => m) };
const withJanuary = (change: Partial<CommitmentMonth>): Commitments => ({ ...DATA, months: [month(1, change), ...MONTHS.slice(1)] });
const PLANS = withJanuary({ installments: [{ name: "Geladeira", number: 2, total: 4, amountCents: 30000 }] });
// jsdom has no layout, so it cannot check contrast (Bedrock's tokens.test.ts does); the page is not a whole document, so no landmarks.
const AXE = { rules: { "color-contrast": { enabled: false }, region: { enabled: false } } };

const width = (desktop: boolean) => vi.stubGlobal("matchMedia", () => ({ matches: desktop, addEventListener() {}, removeEventListener() {} }));
const open = (options: Parameters<typeof renderApp>[1] = {}) => renderApp(<ProjectionPage />, { path: "/projection", locale: "en", ...options });

const hiddenPage = () => {
  localStorage.setItem("revenue.hideValues", "1");
  return renderApp(<HideValuesProvider><ProjectionPage /></HideValuesProvider>, { path: "/projection", locale: "en" });
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2030-01-10T15:00:00Z") });
  localStorage.clear();
  vi.mocked(api.getCommitments).mockReset();
  vi.mocked(api.getCommitments).mockResolvedValue(DATA);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const loaded = () => screen.findAllByText("January 2030");
const bars = () => within(screen.getByRole("region", { name: /Month-end balance|Saldo no fim do mês/ })).getAllByRole("button");
const barNames = () => bars().map((b) => b.getAttribute("aria-label"));
const flat = (el: Element) => el.textContent!.replace(/\s/g, " ");
// A dl row as "label value".
const line = (el: Element) => [...el.children].map((c) => c.textContent).join(" ");
const detail = (name: string) => screen.findByRole("region", { name });
const SOURCE_PLAN = "Spending at each category's limit; without one, at its usual spending.";
const SOURCE_PACE = "Spending at the last 3 months' usual spending.";

describe("the months", () => {
  it("asks from this month in São Paulo and says no amount in the subtitle", async () => {
    open();
    await loaded();
    expect(api.getCommitments).toHaveBeenCalledWith("2030-01");
    expect(screen.getByText("What your account holds at each month's end")).toBeTruthy();
  });

  it("on a phone is a list of twelve month buttons with the income meta and the end balance, and no table", async () => {
    vi.mocked(api.getCommitments).mockResolvedValue(withJanuary({ incomeReceived: true }));
    open();
    const list = await screen.findByRole("region", { name: "Coming months" });
    const buttons = within(list).getAllByRole("button");
    expect(buttons).toHaveLength(12);
    expect(buttons[0]!.textContent).toContain("January 2030");
    expect(buttons[0]!.textContent).toContain("Received income R$5,000.00");
    expect(buttons[1]!.textContent).toContain("Expected income R$5,000.00");
    expect(buttons[0]!.textContent).toContain(usd(1001000));
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("on a desktop is a table of exactly six columns, scrolling sideways only inside its box", async () => {
    width(true);
    vi.mocked(api.getCommitments).mockResolvedValue(withJanuary({ incomeReceived: true, startBalanceCents: 1600000 }));
    open();
    const table = await screen.findByRole("table", { name: "Coming months" });
    expect(within(table).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Month", "Starting balance", "Income", "To pay", "End by plan", "End at pace"]);
    expect(within(table).getAllByRole("rowheader")).toHaveLength(12);
    expect(table.parentElement!.className).toContain("overflow-x-auto");
    expect(table.className).not.toContain("min-w-");
    const [jan, feb] = within(table).getAllByRole("row").slice(1);
    // January's income is received, so it is not added: 16,000 - 10,010 = 5,990 to pay.
    expect(within(jan!).getAllByRole("cell").map(flat)).toEqual(["R$16,000.00", "R$5,000.00received", "R$5,990.00", "R$10,010.00", "R$8,819.00"]);
    // 6,000 + 5,000 - 10,020 = 980.
    expect(within(feb!).getAllByRole("cell").map(flat)).toEqual(["R$6,000.00", "R$5,000.00expected", "R$980.00", "R$10,020.00", "R$8,838.00"]);
    expect(table.parentElement!.parentElement!.textContent).toContain("Each card bill counts in the month it is due.");
  });

  it("speaks pt-BR in the table headers", async () => {
    width(true);
    open({ locale: "pt-BR" });
    const table = await screen.findByRole("table", { name: "Próximos meses" });
    expect(within(table).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Mês", "Saldo no início", "Renda", "A pagar", "Fim pelo plano", "Fim no ritmo"]);
  });
});

describe("the series switch", () => {
  it.each([true, false])("plots the plan at first and the pace once chosen, with its source line (desktop %s)", async (desktop) => {
    width(desktop);
    open();
    await loaded();
    expect(screen.getByRole("radio", { name: "By plan" }).getAttribute("aria-checked")).toBe("true");
    expect(barNames()).toHaveLength(12);
    expect(barNames().map((n) => n!.split("balance ")[1])).toEqual(MONTHS.map((m) => usd(m.endBalanceCents!)));
    expect(screen.getByText(SOURCE_PLAN)).toBeTruthy();
    expect(screen.queryByText(SOURCE_PACE)).toBeNull();
    await userEvent.click(screen.getByRole("radio", { name: "At current pace" }));
    expect(barNames().map((n) => n!.split("balance ")[1])).toEqual(MONTHS.map((m) => usd(m.paceEndBalanceCents!)));
    expect(barNames()[0]).toBe("January 2030: balance R$8,819.00");
    expect(screen.getByText(SOURCE_PACE)).toBeTruthy();
    expect(screen.queryByText(SOURCE_PLAN)).toBeNull();
  });

  it("changes the big figure and its caption with the series, and the phone list with it", async () => {
    open();
    const card = await detail("January 2030");
    expect(card.textContent).toContain("R$10,010.00Month-end balance by plan");
    await userEvent.click(screen.getByRole("radio", { name: "At current pace" }));
    expect(card.textContent).toContain("R$8,819.00Month-end balance at current pace");
    const first = within(screen.getByRole("region", { name: "Coming months" })).getAllByRole("button")[0]!;
    expect(first.textContent).toContain("R$8,819.00");
    expect(first.textContent).not.toContain("R$10,010.00");
  });

  it("draws a negative bar in danger below the baseline and says Short", async () => {
    vi.mocked(api.getCommitments).mockResolvedValue(OVER);
    const view = open();
    await loaded();
    await userEvent.click(screen.getByRole("radio", { name: "At current pace" }));
    expect(view.container.querySelectorAll("span.bg-danger")).toHaveLength(1);
    expect(barNames()[2]).toBe("March 2030: balance -R$900.00");
    await userEvent.click(bars()[2]!);
    expect(within(screen.getByRole("region", { name: "March 2030" })).getByText("Short")).toBeTruthy();
    expect(view.container.querySelectorAll("span.bg-danger.outline-text")).toHaveLength(1);
  });

  it("warns on the short month, naming what is missing and what could cover it", async () => {
    vi.mocked(api.getCommitments).mockResolvedValue({ ...OVER, months: OVER.months.map((m, i) => (i === 2 ? { ...m, paceEndBalanceCents: -90000, endBalanceCents: -50000, otherBills: [...m.otherBills, { id: "ipva", name: "IPVA", cents: 358220, paid: false }] } : i === 1 ? { ...m, leftoverCents: 60000 } : m)) });
    open();
    await loaded();
    await userEvent.click(bars()[2]!);
    const banner = within(screen.getByRole("region", { name: "March 2030" })).getByRole("status");
    expect(banner.textContent).toBe("Coming in March 2030: IPVA R$3,582.20. Short by R$500.00: take it from February 2030's leftover or lower the saving.");
  });

  it("masks the Banner's amounts", async () => {
    vi.mocked(api.getCommitments).mockResolvedValue(OVER);
    hiddenPage();
    await loaded();
    await userEvent.click(bars()[2]!);
    const banner = within(screen.getByRole("region", { name: "March 2030" })).getByRole("status");
    expect(banner.textContent).toContain("Short by hidden value");
    expect(banner.textContent).not.toMatch(/R\$/);
  });

  it("says nothing of shortage when no month is under zero", async () => {
    open();
    await loaded();
    expect(screen.queryByText("Short")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("the chosen month", () => {
  it.each([true, false])("is a chain from the starting balance to the Month-end balance, with the bridge (desktop %s)", async (desktop) => {
    width(desktop);
    open();
    const card = await detail("January 2030");
    const [chain, bridge] = card.querySelectorAll("dl");
    expect([...chain!.children].map(line)).toEqual([
      "Starting balance R$6,000.00", "+ Income R$5,000.00expected", "− Still to pay this month R$990.00", "Month-end balance R$10,010.00",
    ]);
    expect([...bridge!.children].map(line)).toEqual([
      "Leftover by plan R$1,201.00", "+ Card bills due later R$1,400.00", "+ Carried in from earlier months R$7,409.00", "Month-end balance R$10,010.00",
    ]);
    expect(card.textContent).toContain("From leftover to balance");
  });

  it("lists each category over its plan at the pace, and what the others under it give back, adding up to the pace Leftover", async () => {
    // Plan Leftover 1,201: less 500 over the plan, plus 600 and 400 under it, is 1,701 (the API's pace Leftover).
    vi.mocked(api.getCommitments).mockResolvedValue(withJanuary({ paceLeftoverCents: 170100, planned: [
      { category: "eating_out", cents: 100000, paceCents: 40000, limited: true },
      { category: "transport", cents: 50000, paceCents: 10000, limited: true },
      { category: "groceries", cents: 30000, paceCents: 80000, limited: true },
    ] }));
    open();
    const card = await detail("January 2030");
    expect(card.querySelectorAll("dl")).toHaveLength(2);
    await userEvent.click(screen.getByRole("radio", { name: "At current pace" }));
    const [, gaps] = card.querySelectorAll("dl");
    expect([...gaps!.children].map(line)).toEqual([
      "Leftover by plan R$1,201.00", "− Groceries over plan R$500.00", "+ Under plan in other categories R$1,000.00", "Leftover at current pace R$1,701.00",
    ]);
  });

  it("has no category rows when none is over its plan", async () => {
    vi.mocked(api.getCommitments).mockResolvedValue(withJanuary({ planned: [{ category: "groceries", cents: 80000, paceCents: 30000, limited: true }] }));
    open();
    const card = await detail("January 2030");
    await userEvent.click(screen.getByRole("radio", { name: "At current pace" }));
    expect(card.textContent).not.toContain("over plan");
  });

  it("chains the pace's own figures when the pace is chosen", async () => {
    // Pace end 8,819: 6,000 + 5,000 - 2,181 to pay; Leftover at pace 10 + 1,400 due later + 7,409 carried in.
    open();
    const card = await detail("January 2030");
    await userEvent.click(screen.getByRole("radio", { name: "At current pace" }));
    const [chain, bridge] = card.querySelectorAll("dl");
    expect([...chain!.children].map(line)).toContain("− Still to pay this month R$2,181.00");
    expect([...bridge!.children].map(line)).toEqual(["Leftover at current pace R$10.00", "+ Card bills due later R$1,400.00", "+ Carried in from earlier months R$7,409.00", "Month-end balance R$8,819.00"]);
  });

  it("has the bridge only in the current month", async () => {
    // Even a later month that carries the fields gets no bridge.
    vi.mocked(api.getCommitments).mockResolvedValue({ ...DATA, months: MONTHS.map((m, i) => (i === 2 ? { ...m, cardBillsDueLaterCents: 1000 } : m)) });
    open();
    const card = await detail("January 2030");
    expect(card.querySelectorAll("dl")).toHaveLength(2);
    await userEvent.click(bars()[2]!);
    const march = await detail("March 2030");
    expect(march.querySelectorAll("dl")).toHaveLength(1);
    expect(march.textContent).not.toContain("From leftover to balance");
    expect(march.textContent).toContain("+ Income");
  });

  it("says received income is already in the balance, without a plus and without adding it", async () => {
    vi.mocked(api.getCommitments).mockResolvedValue(withJanuary({ incomeReceived: true, startBalanceCents: 1600000 }));
    open();
    const dl = (await detail("January 2030")).querySelector("dl")!;
    expect([...dl.children].map(line)).toEqual([
      "Starting balance R$16,000.00", "Income received, already in the balance R$5,000.00received", "− Still to pay this month R$5,990.00", "Month-end balance R$10,010.00",
    ]);
  });

  it("signs a negative carried-in line", async () => {
    // 10,010 - 1,201 - 14,000 = -5,191.
    vi.mocked(api.getCommitments).mockResolvedValue(withJanuary({ cardBillsDueLaterCents: 1400000 }));
    open();
    const bridge = (await detail("January 2030")).querySelectorAll("dl")[1]!;
    expect([...bridge.children].map(line)[2]).toBe("− Carried in from earlier months R$5,191.00");
  });

  it("shows dashes for a month without a balance while an income is set", async () => {
    vi.mocked(api.getCommitments).mockResolvedValue(withJanuary({ startBalanceCents: undefined, incomeCents: undefined, endBalanceCents: undefined, paceEndBalanceCents: undefined, cardBillsDueLaterCents: undefined }));
    open();
    const card = await detail("January 2030");
    expect(card.querySelectorAll("dl")).toHaveLength(1);
    expect(within(card).getAllByText("No value").length).toBeGreaterThanOrEqual(5);
    expect(within(card).queryByText("Short")).toBeNull();
  });

  it("starts with this month and follows a click on a row", async () => {
    width(true);
    open();
    const table = await screen.findByRole("table");
    expect(screen.getByRole("region", { name: "January 2030" })).toBeTruthy();
    await userEvent.click(within(table).getByRole("button", { name: /March 2030/ }));
    expect(screen.getByRole("region", { name: "March 2030" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "January 2030" })).toBeNull();
    const feb = within(table).getByRole("button", { name: /February 2030/ });
    feb.focus();
    await userEvent.keyboard("{Enter}");
    expect(feb.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("region", { name: "February 2030" })).toBeTruthy();
  });

  it("follows a tap on a phone row and on a bar", async () => {
    open();
    const list = await screen.findByRole("region", { name: "Coming months" });
    await userEvent.click(within(list).getByRole("button", { name: /March 2030/ }));
    expect(screen.getByRole("region", { name: "March 2030" })).toBeTruthy();
    await userEvent.click(bars()[4]!);
    expect(screen.getByRole("region", { name: "May 2030" })).toBeTruthy();
    expect(bars()[4]!.getAttribute("aria-pressed")).toBe("true");
  });
});

describe("the months heading", () => {
  it.each([true, false])("is a heading on both widths (desktop %s)", async (desktop) => {
    width(desktop);
    open();
    await loaded();
    expect(screen.getByRole("heading", { name: "Coming months" })).toBeTruthy();
  });
});

describe("limits far from usual", () => {
  it.each([true, false])("lists each far category with both figures, largest gap first, and leaves out the near one (desktop %s)", async (desktop) => {
    width(desktop);
    open();
    await loaded();
    const card = screen.getByRole("region", { name: "Limits far from usual" });
    expect([...card.querySelectorAll("li")].map(flat)).toEqual([
      "Eating outLimit R$800.00 · usual R$2,000.00",
      "TransportLimit R$300.00 · usual R$0.00",
    ]);
  });

  it("is absent when no category is far", async () => {
    vi.mocked(api.getCommitments).mockResolvedValue({ ...DATA, limits: [LIMITS[1]!] });
    open();
    await loaded();
    expect(screen.queryByRole("region", { name: "Limits far from usual" })).toBeNull();
  });

  it("speaks pt-BR", async () => {
    open({ locale: "pt-BR" });
    const card = await screen.findByRole("region", { name: "Limites longe do habitual" });
    expect(card.textContent).toContain("Restaurantes");
    expect(flat(card)).toContain("Limite R$ 800,00 · habitual R$ 2.000,00");
  });
});

describe("income", () => {
  it.each([true, false])("without income there is a link to Settings and no chart or sum (desktop %s)", async (desktop) => {
    width(desktop);
    vi.mocked(api.getCommitments).mockResolvedValue(NO_INCOME);
    open();
    const link = await screen.findByRole("link", { name: "Set monthly income" });
    expect(link.getAttribute("href")).toBe("/settings");
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.queryByRole("region", { name: "January 2030" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Limits far from usual" })).toBeNull();
    expect(screen.getByText("What your account holds at each month's end")).toBeTruthy();
  });

  it("without income the table keeps six columns and shows a dash for every balance", async () => {
    width(true);
    vi.mocked(api.getCommitments).mockResolvedValue(NO_INCOME);
    open();
    const table = await screen.findByRole("table");
    expect(within(table).getAllByRole("columnheader")).toHaveLength(6);
    const jan = within(table).getAllByRole("row")[1]!;
    expect(within(jan).getAllByRole("cell").map((c) => c.textContent)).toEqual(Array(5).fill("—No value"));
  });

  it("without income the phone list shows a dash for the balance and no income meta", async () => {
    vi.mocked(api.getCommitments).mockResolvedValue(NO_INCOME);
    open();
    const list = await screen.findByRole("region", { name: "Coming months" });
    expect(within(list).getAllByRole("button")).toHaveLength(12);
    expect(within(list).getAllByText("—")).toHaveLength(12);
    expect(list.textContent).not.toContain("income R$");
  });

  it("with income there is no such link", async () => {
    open();
    await loaded();
    expect(screen.queryByRole("link", { name: "Set monthly income" })).toBeNull();
  });
});

describe("hide values", () => {

  it.each([true, false])("masks the table or list, the bars, the chain, the limits and the subtitle (desktop %s)", async (desktop) => {
    width(desktop);
    vi.mocked(api.getCommitments).mockResolvedValue(OVER);
    const { container } = hiddenPage();
    await loaded();
    expect(container.textContent).not.toMatch(/\d[,.]\d\d/);
    expect(barNames()[0]).toBe("January 2030: balance hidden value");
    expect(screen.getAllByText("hidden value").length).toBeGreaterThan(8);
  });

  it("masks every amount of the detail's chain and bridge and keeps their labels", async () => {
    const { container } = hiddenPage();
    const card = await detail("January 2030");
    for (const dl of card.querySelectorAll("dl")) expect(dl.textContent).not.toMatch(/\d/);
    expect(card.textContent).toContain("Carried in from earlier months");
    expect(container.querySelectorAll("dl dd")).toHaveLength(8);
  });

  it("masks the limits' figures", async () => {
    hiddenPage();
    const card = await screen.findByRole("region", { name: "Limits far from usual" });
    expect(card.textContent).not.toMatch(/\d/);
    expect(card.textContent).toContain("Limit hidden value · usual hidden value");
  });
});

describe("installment plans in progress", () => {
  it("lists a plan under the months with where it stands and when it ends", async () => {
    vi.mocked(api.getCommitments).mockResolvedValue(PLANS);
    open();
    const section = await screen.findByRole("region", { name: "Installments in progress" });
    expect(section.textContent).toContain("Geladeira");
    expect(section.textContent).toContain("R$300.00");
    expect(section.textContent).toContain("next 2 of 4 · last in March 2030");
    expect(section.querySelector("[data-slot=list-row] svg")).not.toBeNull();
    expect(within(section).queryByRole("progressbar")).toBeNull();
    expect(within(section).getByRole("heading", { name: "Installments in progress" })).toBeTruthy();
  });

  it("masks a plan's amount", async () => {
    vi.mocked(api.getCommitments).mockResolvedValue(PLANS);
    hiddenPage();
    const section = await screen.findByRole("region", { name: "Installments in progress" });
    expect(section.textContent).not.toMatch(/\d+\.\d\d/);
  });

  it("shows none without plans", async () => {
    open();
    await loaded();
    expect(screen.queryByRole("region", { name: "Installments in progress" })).toBeNull();
  });
});

describe("states", () => {
  it("shows a loading status while the read is pending", async () => {
    vi.mocked(api.getCommitments).mockReturnValue(new Promise(() => {}));
    open();
    expect((await screen.findByRole("status")).textContent).toBe("Loading the projection…");
  });

  it("offers a retry when the read fails", async () => {
    vi.mocked(api.getCommitments).mockRejectedValueOnce(new Error("x"));
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Try again" }));
    await loaded();
  });

  it("speaks pt-BR", async () => {
    open({ locale: "pt-BR" });
    await waitFor(() => expect(screen.getAllByText("Janeiro de 2030").length).toBeGreaterThan(0));
    expect(screen.getByRole("heading", { level: 1, name: "Projeção" })).toBeTruthy();
    expect(screen.getByText("Quanto fica na conta no fim de cada mês")).toBeTruthy();
    expect(screen.getByText("Gastos nos limites de cada categoria; sem limite, no gasto habitual.")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Saldo no fim do mês" })).toBeTruthy();
    expect(screen.getByText("Da sobra ao saldo")).toBeTruthy();
  });
});

describe("accessibility", () => {
  const violations = async () =>
    (await axe.run(document.body, AXE)).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
  describe.each([["dark", "pt-BR"], ["light", "pt-BR"], ["dark", "en"], ["light", "en"]] as const)("%s %s", (theme, locale) => {
    it.each([true, false])("screen with a negative balance, limits and plans, desktop %s", async (desktop) => {
      width(desktop);
      vi.mocked(api.getCommitments).mockResolvedValue({ ...OVER, months: [PLANS.months[0]!, ...OVER.months.slice(1)] });
      open({ theme, locale });
      await screen.findAllByRole(desktop ? "table" : "region", desktop ? {} : { name: /Coming months|Próximos meses/ });
      expect(await violations()).toEqual([]);
    });
    it("screen without income", async () => {
      vi.mocked(api.getCommitments).mockResolvedValue(NO_INCOME);
      open({ theme, locale });
      await screen.findByRole("link");
      expect(await violations()).toEqual([]);
    });
  });
});

describe("Bedrock lists", () => {
  it.each([[true, 2], [false, 3]])("has the artboard's br-list count: months on a phone only, limits and plans always (desktop %s)", async (desktop, count) => {
    width(desktop);
    vi.mocked(api.getCommitments).mockResolvedValue(PLANS);
    open();
    await loaded();
    expect(document.querySelectorAll("[data-slot=\"list\"]").length).toBe(count);
  });
});
