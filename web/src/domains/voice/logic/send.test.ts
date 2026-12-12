import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChoreWire } from "../../chores/api/api";

const calls = vi.hoisted(() => ({
  createChore: vi.fn(),
  updateChore: vi.fn(),
  acceptTask: vi.fn(),
  takeTask: vi.fn(),
  refuseTask: vi.fn(),
  recordCompletion: vi.fn(),
}));
vi.mock("../../chores/api/api", () => ({ createChore: calls.createChore, updateChore: calls.updateChore }));
vi.mock("../../dayplan/api/api", () => ({
  acceptTask: calls.acceptTask,
  takeTask: calls.takeTask,
  refuseTask: calls.refuseTask,
  recordCompletion: calls.recordCompletion,
}));

import type { PlainAction } from "../api/api";
import { sendAction } from "./send";

const KNOWN = new Set(["r1", "r2"]);
const record = (people: string[][]): PlainAction => ({ kind: "record", choreId: "c1", choreName: "x", on: "2026-11-24", people, heldBy: [], alreadyRecorded: false });

const body: ChoreWire = {
  name: "Water the plants",
  category: "garden",
  demands: [],
  baseEffort: 2,
  importance: "normal",
  people: 1,
  intervalDays: 7,
  allowedWeekdays: [],
  buildsUp: false,
};

beforeEach(() => {
  for (const fn of Object.values(calls)) fn.mockReset().mockResolvedValue({ kind: "ok" });
});

describe("sendAction", () => {
  it("creates a Chore with the body", async () => {
    expect(await sendAction({ kind: "create_chore", choreName: "Water the plants", body }, KNOWN)).toEqual({ kind: "ok" });
    expect(calls.createChore).toHaveBeenCalledWith(body);
  });

  it("edits a Chore by id with the body", async () => {
    await sendAction({ kind: "edit_chore", choreId: "c1", choreName: "x", changed: ["name"], body }, KNOWN);
    expect(calls.updateChore).toHaveBeenCalledWith("c1", body);
  });

  it.each(["accept", "take", "refuse"] as const)("%s calls its own Task function with the id", async (kind) => {
    await sendAction({ kind, taskId: "t9", choreName: "x" }, KNOWN);
    expect(calls[`${kind}Task`]).toHaveBeenCalledWith("t9");
    for (const [name, fn] of Object.entries(calls)) if (name !== `${kind}Task`) expect(fn).not.toHaveBeenCalled();
  });

  it("keeps the raw failure kind and a conflict's code", async () => {
    calls.takeTask.mockResolvedValue({ kind: "conflict", code: "restricted" });
    expect(await sendAction({ kind: "take", taskId: "t", choreName: "x" }, KNOWN)).toEqual({ kind: "failed", reason: "conflict:restricted" });
    calls.createChore.mockResolvedValue({ kind: "invalid", fields: {} });
    expect(await sendAction({ kind: "create_chore", choreName: "x", body }, KNOWN)).toEqual({ kind: "failed", reason: "invalid" });
  });

  it("never sends a choice", async () => {
    expect(await sendAction({ kind: "choice", candidates: [] }, KNOWN)).toEqual({ kind: "failed", reason: "choice" });
    for (const fn of Object.values(calls)) expect(fn).not.toHaveBeenCalled();
  });

  it("records a Completion for the day and every person, flat", async () => {
    expect(await sendAction(record([["r1"], ["r2"]]), KNOWN)).toEqual({ kind: "ok" });
    expect(calls.recordCompletion).toHaveBeenCalledWith("c1", { on: "2026-11-24", residentIds: ["r1", "r2"] });
  });

  it("fails a record naming a Resident the app does not hold, sending nothing", async () => {
    expect(await sendAction(record([["r1"], ["stranger"]]), KNOWN)).toEqual({ kind: "failed", reason: "unknown_resident" });
    expect(calls.recordCompletion).not.toHaveBeenCalled();
  });

  it("never sends a record with a person still to pick", async () => {
    expect(await sendAction(record([["r1", "r2"]]), KNOWN)).toEqual({ kind: "failed", reason: "choice" });
    expect(calls.recordCompletion).not.toHaveBeenCalled();
  });

  it("keeps a record's conflict code", async () => {
    calls.recordCompletion.mockResolvedValue({ kind: "conflict", code: "already_recorded" });
    expect(await sendAction(record([["r1"]]), KNOWN)).toEqual({ kind: "failed", reason: "conflict:already_recorded" });
  });
});
