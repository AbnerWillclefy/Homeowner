import type { OtherDone, PlanTask, ResidentTasks } from "../api/api";

/** One Task of another Resident in the "Dos outros" list. */
export interface OtherRow {
  id: string;
  choreName: string;
  category?: string;
  /** Who holds it: more than one for a two-person Task, which is listed once. */
  residentIds: string[];
  state: "done" | "committed" | "proposed";
  /** An instant for a done Task; null for an open one. */
  completedAt: string | null;
  /** The open Task, to open its Sheet; absent on a done row, which opens its Resident's page. */
  task?: PlanTask;
}

/** Every other Resident's Tasks as one list: done first, oldest first, then the open ones in the plan's order. A two-person Task is one row. */
export function otherRows(others: ResidentTasks[]): OtherRow[] {
  const rows = new Map<string, OtherRow>();
  const add = (id: string, residentId: string, row: Omit<OtherRow, "id" | "residentIds">) => {
    const seen = rows.get(id);
    if (seen) seen.residentIds.push(residentId);
    else rows.set(id, { id, residentIds: [residentId], ...row });
  };
  for (const other of others) {
    for (const d of other.done as OtherDone[]) add(d.id, other.residentId, { choreName: d.choreName, category: d.category, state: "done", completedAt: d.completedAt });
    for (const t of other.tasks as PlanTask[]) add(t.id, other.residentId, { choreName: t.choreName, category: t.category, state: t.committed ? "committed" : "proposed", completedAt: null, task: t });
  }
  const all = [...rows.values()];
  const done = all.filter((r) => r.state === "done").sort((a, b) => Date.parse(a.completedAt!) - Date.parse(b.completedAt!));
  return [...done, ...all.filter((r) => r.state !== "done")];
}

/** The heading's caption: the one other Resident by name, or `residentId` null for the sum across several. Null with nothing to say. */
export function othersCaption(rows: OtherRow[]): { residentId: string | null; done: number; total: number } | null {
  if (rows.length === 0) return null;
  const holders = new Set(rows.flatMap((r) => r.residentIds));
  return { residentId: holders.size === 1 ? [...holders][0]! : null, done: rows.filter((r) => r.state === "done").length, total: rows.length };
}
