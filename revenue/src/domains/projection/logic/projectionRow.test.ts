import { describe, expect, it } from "vitest";
import type { CommitmentMonth } from "../../overview/api/api";
import { projectionRow, seriesCents } from "./projectionRow";

const month = (change: Partial<CommitmentMonth> = {}): CommitmentMonth => ({
  month: "2030-01", installments: [], cards: [], otherBills: [], otherInstallmentsCents: 0, planned: [], plannedCents: 0, totalCents: 0, ...change,
});

// Start 6,800 + income 12,500 - to pay 16,060 = 3,240; leftover 1,200 + card bills due later 1,400 + carried in 640 = 3,240.
const CHAIN = { startBalanceCents: 680000, incomeCents: 1250000, incomeReceived: false, endBalanceCents: 324000, paceEndBalanceCents: 200000, leftoverCents: 120000, cardBillsDueLaterCents: 140000 };

describe("projectionRow", () => {
  it("maps the chain of a current month whose income is still to come", () => {
    const row = projectionRow(month(CHAIN));
    expect(row).toMatchObject({ startCents: 680000, incomeCents: 1250000, incomeReceived: false, endCents: 324000, paceEndCents: 200000, dueLaterCents: 140000 });
    expect(row.toPayCents).toBe(1606000);
    expect(row.startCents! + row.incomeCents! - row.toPayCents!).toBe(row.endCents);
    expect(row.carriedInCents).toBe(64000);
    expect(row.leftoverCents! + row.dueLaterCents! + row.carriedInCents!).toBe(row.endCents);
  });

  it("does not add an income that is already in the balance", () => {
    const row = projectionRow(month({ ...CHAIN, incomeReceived: true, startBalanceCents: 1930000 }));
    expect(row.toPayCents).toBe(1606000);
    expect(row.startCents! - row.toPayCents!).toBe(row.endCents);
  });

  it("gives a later month no bridge", () => {
    const row = projectionRow(month({ ...CHAIN, cardBillsDueLaterCents: undefined }));
    expect(row.dueLaterCents).toBeNull();
    expect(row.carriedInCents).toBeNull();
    expect(row.toPayCents).toBe(1606000);
  });

  it("reads absent fields as null", () => {
    expect(projectionRow(month())).toMatchObject({ startCents: null, incomeCents: null, incomeReceived: false, endCents: null, paceEndCents: null, toPayCents: null, paceToPayCents: null, dueLaterCents: null, carriedInCents: null, leftoverCents: null, paceLeftoverCents: null });
  });

  it("reads the by-pace to-pay from the pace end", () => {
    expect(projectionRow(month(CHAIN)).paceToPayCents).toBe(680000 + 1250000 - 200000);
  });

  it("picks the end of the shown series, null without income", () => {
    const row = projectionRow(month(CHAIN));
    expect([seriesCents(row, "plan"), seriesCents(row, "pace")]).toEqual([324000, 200000]);
    expect(seriesCents(projectionRow(month()), "pace")).toBeNull();
  });
});
