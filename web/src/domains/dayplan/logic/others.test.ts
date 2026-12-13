import { describe, expect, it } from "vitest";
import type { OtherDone, ResidentTasks } from "../api/api";
import { task } from "../testing/fixtures";
import { othersCaption, otherRows } from "./others";

const doneAt = (id: string, at: string, extra: Partial<OtherDone> = {}): OtherDone => ({ id, choreName: `Chore ${id}`, completedAt: `2026-10-11T${at}:00Z`, with: [], ...extra });
const ana = (tasks: ResidentTasks["tasks"], done: OtherDone[]): ResidentTasks => ({ residentId: "ana", tasks, done });

describe("otherRows", () => {
  it("lists done first by time, then open Tasks, each with what state it is in", () => {
    const rows = otherRows([ana([{ ...task("o1"), committed: true }, task("o2")], [doneAt("d2", "09:15"), doneAt("d1", "08:40")])]);
    expect(rows.map((r) => [r.id, r.state])).toEqual([["d1", "done"], ["d2", "done"], ["o1", "committed"], ["o2", "proposed"]]);
  });

  it("shows a two-person Task once, under both holders", () => {
    const shared = { ...task("o1"), with: ["bia"] };
    const rows = otherRows([ana([shared], []), { residentId: "bia", tasks: [{ ...shared, with: ["ana"] }], done: [] }]);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.residentIds).toEqual(["ana", "bia"]);
  });

  it("carries the open Task on its row, and nothing on a done one", () => {
    const rows = otherRows([ana([task("o1")], [doneAt("d1", "08:40")])]);
    expect(rows.find((r) => r.id === "d1")!.task).toBeUndefined();
    expect(rows.find((r) => r.id === "o1")!.task).toEqual(task("o1"));
  });

  it("is empty when nobody else has anything", () => {
    expect(otherRows([ana([], [])])).toEqual([]);
  });
});

describe("othersCaption", () => {
  it("names the Resident when only one other Resident has Tasks", () => {
    const rows = otherRows([ana([task("o1")], [doneAt("d1", "08:40"), doneAt("d2", "09:15")]), { residentId: "bia", tasks: [], done: [] }]);
    expect(othersCaption(rows)).toEqual({ residentId: "ana", done: 2, total: 3 });
  });

  it("sums without a name when two or more Residents have Tasks", () => {
    const rows = otherRows([ana([task("o1")], [doneAt("d1", "08:40")]), { residentId: "bia", tasks: [task("o2")], done: [] }]);
    expect(othersCaption(rows)).toEqual({ residentId: null, done: 1, total: 3 });
  });

  it("is null with no rows", () => {
    expect(othersCaption([])).toBeNull();
  });
});
