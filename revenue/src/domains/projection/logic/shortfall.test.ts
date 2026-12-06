import { describe, expect, it } from "vitest";
import type { CommitmentMonth } from "../../overview/api/api";
import { paceGaps, shortfall } from "./shortfall";

const m = (month: string, change: Partial<CommitmentMonth> = {}) => ({ month, otherBills: [], endBalanceCents: 1000, paceEndBalanceCents: 1000, leftoverCents: 0, paceLeftoverCents: 0, savingCents: 0, ...change }) as unknown as CommitmentMonth;
const ipva = { id: "b2", name: "IPVA", cents: 358220, paid: false };
const rent = { id: "b1", name: "Aluguel", cents: 200000, paid: false };

describe("shortfall", () => {
  it.each([
    ["is null when the month ends at zero", [m("2030-01"), m("2030-02", { endBalanceCents: 0 })], null],
    ["is null for a month without a balance", [m("2030-01"), m("2030-02", { endBalanceCents: undefined })], null],
    ["names the bills the previous month did not have", [m("2030-01", { otherBills: [rent] }), m("2030-02", { endBalanceCents: -300, otherBills: [rent, ipva] })], { shortCents: 300, newBills: [{ name: "IPVA", cents: 358220 }], fromPrevious: null, fromSaving: false }],
    ["has no bills to name in the first month", [m("2030-02", { endBalanceCents: -300, otherBills: [ipva] })], { shortCents: 300, newBills: [], fromPrevious: null, fromSaving: false }],
    ["offers the previous month's Leftover when it covers the shortfall", [m("2030-01", { leftoverCents: 300 }), m("2030-02", { endBalanceCents: -300 })], { shortCents: 300, newBills: [], fromPrevious: "2030-01", fromSaving: false }],
    ["does not offer a Leftover that is too small", [m("2030-01", { leftoverCents: 299 }), m("2030-02", { endBalanceCents: -300 })], { shortCents: 300, newBills: [], fromPrevious: null, fromSaving: false }],
    ["offers lowering the saving only when there is one", [m("2030-01"), m("2030-02", { endBalanceCents: -300, savingCents: 1 })], { shortCents: 300, newBills: [], fromPrevious: null, fromSaving: true }],
  ])("%s", (_, months, want) => {
    expect(shortfall(months, months[months.length - 1]!.month, "plan")).toEqual(want);
  });

  it("reads the pace's own balance and Leftover when the pace is shown", () => {
    const months = [m("2030-01", { leftoverCents: 0, paceLeftoverCents: 300 }), m("2030-02", { paceEndBalanceCents: -300 })];
    expect(shortfall(months, "2030-02", "pace")).toMatchObject({ shortCents: 300, fromPrevious: "2030-01" });
    expect(shortfall(months, "2030-02", "plan")).toBeNull();
  });
});

describe("paceGaps", () => {
  it("lists each category over the plan and sums what the others give back", () => {
    const planned = [
      { category: "eating_out", cents: 1000, paceCents: 400, limited: true },
      { category: "transport", cents: 500, paceCents: 100, limited: true },
      { category: "groceries", cents: 300, paceCents: 800, limited: true },
      { category: "health", cents: 200, paceCents: 200, limited: false },
    ];
    expect(paceGaps(planned)).toEqual({ over: [{ category: "eating_out", cents: 600 }, { category: "transport", cents: 400 }], backCents: 500 });
  });
});
