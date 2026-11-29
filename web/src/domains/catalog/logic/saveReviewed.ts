import type { Chore, SaveChoreResult } from "../../chores/api/api";
import type { ChoreWire } from "../../chores/api/api";
import type { FieldCodes } from "../../home/api/api";
import { toWire, type ReviewItem } from "./review";

type Refused = Exclude<SaveChoreResult, { kind: "ok" }>;

export interface SaveReport {
  saved: { key: number; chore: Chore }[];
  failed: { key: number; result: Refused }[];
}

/**
 * Creates the reviewed Chores one by one, in list order: `POST /home/chores` takes one Chore, so some can save
 * and others fail. A refusal of one item does not stop the rest. No connection (or no session) would fail every
 * remaining item the same way, so the loop stops there and marks them not saved.
 */
export async function saveReviewed(items: readonly ReviewItem[], create: (chore: ChoreWire) => Promise<SaveChoreResult>): Promise<SaveReport> {
  const report: SaveReport = { saved: [], failed: [] };
  const wires = toWire(items);
  for (const [index, item] of items.entries()) {
    const stop = report.failed.find((f) => f.result.kind === "offline" || f.result.kind === "not-signed-in");
    const result: SaveChoreResult = stop ? stop.result : await create(wires[index]!);
    if (result.kind === "ok") report.saved.push({ key: item.key, chore: result.chore });
    else report.failed.push({ key: item.key, result });
  }
  return report;
}

/**
 * What is left to review after a save: only the items that did not save (so a retry never creates a saved Chore
 * twice), and the API's field errors of each refused one, keyed by `ReviewItem.key`.
 */
export function unsaved(items: readonly ReviewItem[], report: SaveReport): { items: ReviewItem[]; errors: Record<number, FieldCodes> } {
  const failed = new Map(report.failed.map((f) => [f.key, f.result]));
  const errors: Record<number, FieldCodes> = {};
  for (const [key, result] of failed) if (result.kind === "invalid") errors[key] = result.fields;
  return { items: items.filter((item) => failed.has(item.key)), errors };
}
