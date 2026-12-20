import { describe, expect, it } from "vitest";
import type { Chore, ChoreWire, SaveChoreResult } from "../../chores/api/api";
import { emptyForm } from "../../chores/logic/form";
import type { ReviewItem } from "./review";
import { saveReviewed, unsaved } from "./saveReviewed";

const item = (key: number, name: string): ReviewItem => ({ key, catalogId: "x", instance: null, checked: true, existing: false, form: { ...emptyForm(), name } });

const stored = (wire: ChoreWire, id: string): Chore => ({ ...wire, id, intervalDays: null, responsibleResidentId: null }) as Chore;

/** A fake POST /home/chores: refuses the names in `refused` with the given result, stores the rest. */
function fakeCreate(refused: Record<string, SaveChoreResult> = {}) {
  const sent: string[] = [];
  const create = async (wire: ChoreWire): Promise<SaveChoreResult> => {
    sent.push(wire.name);
    return refused[wire.name] ?? { kind: "ok", chore: stored(wire, `id-${sent.length}`) };
  };
  return { create, sent };
}

const ITEMS = [item(0, "A"), item(1, "B"), item(2, "C")];

describe("saveReviewed", () => {
  it("creates every item in list order and reports them all saved", async () => {
    const { create, sent } = fakeCreate();
    const report = await saveReviewed(ITEMS, create);
    expect(sent).toEqual(["A", "B", "C"]);
    expect(report.saved.map((s) => s.key)).toEqual([0, 1, 2]);
    expect(report.failed).toEqual([]);
  });

  it("keeps going past a refusal and reports which items failed", async () => {
    const { create, sent } = fakeCreate({ B: { kind: "error" } });
    const report = await saveReviewed(ITEMS, create);
    expect(sent).toEqual(["A", "B", "C"]);
    expect(report.saved.map((s) => s.key)).toEqual([0, 2]);
    expect(report.failed.map((f) => f.key)).toEqual([1]);
  });

  it("stops at the first offline answer and marks the rest as not saved", async () => {
    const { create, sent } = fakeCreate({ B: { kind: "offline" } });
    const report = await saveReviewed(ITEMS, create);
    expect(sent).toEqual(["A", "B"]);
    expect(report.failed.map((f) => f.key)).toEqual([1, 2]);
  });
});

describe("unsaved", () => {
  it("leaves only the failed items, with a refused item's field errors under its key", async () => {
    const { create } = fakeCreate({ B: { kind: "invalid", fields: { baseEffort: "out_of_range" } }, C: { kind: "error" } });
    const report = await saveReviewed(ITEMS, create);
    const rest = unsaved(ITEMS, report);
    expect(rest.items.map((i) => i.key)).toEqual([1, 2]);
    expect(rest.errors).toEqual({ 1: { baseEffort: "out_of_range" } });
  });

  it("a retry of what is left never sends an item that saved", async () => {
    const first = fakeCreate({ B: { kind: "error" } });
    const rest = unsaved(ITEMS, await saveReviewed(ITEMS, first.create));
    const retry = fakeCreate();
    const report = await saveReviewed(rest.items, retry.create);
    expect(retry.sent).toEqual(["B"]);
    expect(unsaved(rest.items, report).items).toEqual([]);
  });
});
