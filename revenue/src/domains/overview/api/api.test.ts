import { beforeEach, describe, expect, it, vi } from "vitest";
import { getCommitments, getHistory } from "./api";

const get = vi.fn<(url: string, config?: { params?: unknown }) => Promise<{ status: number; data?: unknown }>>();
vi.mock("../../../api/client", () => ({ apiClient: { get: (url: string, config?: { params?: unknown }) => get(url, config) } }));

beforeEach(() => get.mockReset());

const month = {
  month: "2026-11", installments: [], cards: [], otherBills: [], otherInstallmentsCents: 0, planned: [], plannedCents: 0,
  totalCents: 1000, leftoverCents: 500, dailyAllowanceCents: 50, pace: { spentCents: [100, 200], lineEndCents: 900 },
};

describe("getCommitments", () => {
  it("asks for the month and returns the parsed body", async () => {
    get.mockResolvedValue({ status: 200, data: { monthlyIncomeCents: 1500, limits: [], months: [month] } });
    const result = await getCommitments("2026-11");
    expect(get).toHaveBeenCalledWith("/me/finance/commitments", { params: { from: "2026-11" } });
    expect(result.months[0]!.pace).toEqual({ spentCents: [100, 200], lineEndCents: 900 });
  });
  it("reads absent allowance, pace and leftover as absent", async () => {
    const { dailyAllowanceCents, pace, leftoverCents, ...bare } = month;
    get.mockResolvedValue({ status: 200, data: { monthlyIncomeCents: null, limits: [], months: [bare] } });
    const result = await getCommitments("2026-11");
    expect(result.monthlyIncomeCents).toBeNull();
    expect(result.months[0]!.pace).toBeUndefined();
  });
  it("rejects a malformed body", async () => {
    get.mockResolvedValue({ status: 200, data: { monthlyIncomeCents: 1, limits: [], months: [{ ...month, pace: { spentCents: "x", lineEndCents: 1 } }] } });
    await expect(getCommitments("2026-11")).rejects.toThrow();
  });
  it("rejects a card whose dueOn is not a string", async () => {
    const card = { sourceId: "s", name: "Nubank", amountCents: 1, billDaysKnown: true, dueOn: 5 };
    get.mockResolvedValue({ status: 200, data: { monthlyIncomeCents: 1, limits: [], months: [{ ...month, cards: [card] }] } });
    await expect(getCommitments("2026-11")).rejects.toThrow();
  });
  it("keeps the installments of each month", async () => {
    const installments = [{ name: "Geladeira", number: 2, total: 4, amountCents: 30000 }];
    get.mockResolvedValue({ status: 200, data: { monthlyIncomeCents: 1500, limits: [], months: [{ ...month, installments }] } });
    expect((await getCommitments("2026-11")).months[0]!.installments).toEqual(installments);
  });
  it.each([["no installments", undefined], ["a part without its total", [{ name: "x", number: 1, amountCents: 1 }]]])("rejects %s", async (_, installments) => {
    get.mockResolvedValue({ status: 200, data: { monthlyIncomeCents: 1, limits: [], months: [{ ...month, installments }] } });
    await expect(getCommitments("2026-11")).rejects.toThrow();
  });
  it("keeps the pace plan, its Leftover and each line's pace and limit", async () => {
    const planned = [{ category: "eating_out", cents: 100000, paceCents: 220000, limited: true }];
    get.mockResolvedValue({ status: 200, data: { monthlyIncomeCents: 1500, limits: [], months: [{ ...month, planned, pacePlannedCents: 220000, paceLeftoverCents: -700 }] } });
    expect((await getCommitments("2026-11")).months[0]).toMatchObject({ planned, pacePlannedCents: 220000, paceLeftoverCents: -700 });
  });
  const line = { category: "eating_out", cents: 1, paceCents: 2, limited: true };
  it.each([
    ["a line with a text paceCents", { planned: [{ ...line, paceCents: "1" }] }],
    ["a line without paceCents", { planned: [{ category: "eating_out", cents: 1, limited: true }] }],
    ["a line with a text limited", { planned: [{ ...line, limited: "yes" }] }],
    ["a line without limited", { planned: [{ category: "eating_out", cents: 1, paceCents: 2 }] }],
    ["a null paceLeftoverCents", { paceLeftoverCents: null }],
    ["a text pacePlannedCents", { pacePlannedCents: "1" }],
  ])("rejects %s", async (_, change) => {
    get.mockResolvedValue({ status: 200, data: { monthlyIncomeCents: 1, limits: [], months: [{ ...month, ...change }] } });
    await expect(getCommitments("2026-11")).rejects.toThrow();
  });
  it("keeps the month-end balance chain and the limits", async () => {
    const chain = { startBalanceCents: 680000, incomeCents: 1250000, incomeReceived: false, endBalanceCents: 324000, paceEndBalanceCents: 204000, cardBillsDueLaterCents: 140000 };
    const limits = [{ category: "eating_out", limitCents: 80000, usualCents: 200000 }];
    get.mockResolvedValue({ status: 200, data: { monthlyIncomeCents: 1, limits, months: [{ ...month, ...chain }] } });
    const result = await getCommitments("2026-11");
    expect(result.months[0]).toMatchObject(chain);
    expect(result.limits).toEqual(limits);
  });
  it.each([
    ["a text startBalanceCents", { startBalanceCents: "1" }],
    ["a null incomeCents", { incomeCents: null }],
    ["a text incomeReceived", { incomeReceived: "yes" }],
    ["a null endBalanceCents", { endBalanceCents: null }],
    ["a text paceEndBalanceCents", { paceEndBalanceCents: "1" }],
    ["a text cardBillsDueLaterCents", { cardBillsDueLaterCents: "1" }],
  ])("rejects %s", async (_, change) => {
    get.mockResolvedValue({ status: 200, data: { monthlyIncomeCents: 1, limits: [], months: [{ ...month, ...change }] } });
    await expect(getCommitments("2026-11")).rejects.toThrow();
  });
  it.each([
    ["no limits", undefined],
    ["a limit without its usualCents", [{ category: "eating_out", limitCents: 1 }]],
    ["a limit with a text limitCents", [{ category: "eating_out", limitCents: "1", usualCents: 1 }]],
    ["a limit without its category", [{ limitCents: 1, usualCents: 1 }]],
  ])("rejects %s", async (_, limits) => {
    get.mockResolvedValue({ status: 200, data: { monthlyIncomeCents: 1, limits, months: [month] } });
    await expect(getCommitments("2026-11")).rejects.toThrow();
  });
  it("rejects a failed status", async () => {
    get.mockResolvedValue({ status: 500 });
    await expect(getCommitments("2026-11")).rejects.toThrow();
  });
});

describe("getHistory", () => {
  const row = { month: "2026-11", incomeCents: 980000, spentCents: 500000, savedCents: 120000, categories: [] };
  it("asks for the months ending at `to` and keeps income, spent and saved", async () => {
    get.mockResolvedValue({ status: 200, data: { to: "2026-11", months: [row] } });
    expect(await getHistory("2026-11", 2)).toEqual([{ month: "2026-11", incomeCents: 980000, spentCents: 500000, savedCents: 120000 }]);
    expect(get).toHaveBeenCalledWith("/me/finance/history", { params: { to: "2026-11", months: "2" } });
  });
  it("rejects a month without its income", async () => {
    get.mockResolvedValue({ status: 200, data: { months: [{ ...row, incomeCents: undefined }] } });
    await expect(getHistory("2026-11", 2)).rejects.toThrow();
  });
  it("rejects a failed status", async () => {
    get.mockResolvedValue({ status: 500 });
    await expect(getHistory("2026-11", 2)).rejects.toThrow();
  });
});
