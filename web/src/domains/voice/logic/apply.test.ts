import { describe, expect, it } from "vitest";
import type { VoiceAction } from "../api/api";
import { applyPending, type SendResult } from "./apply";

const accept = (id: string): VoiceAction => ({ kind: "accept", taskId: id, choreName: id });
const none = () => undefined;
const tick = () => new Promise((r) => setTimeout(r));

it("starts the next send only after the previous one resolves, and a failure does not stop the rest", async () => {
  const started: string[] = [];
  const gates: Record<string, (r: SendResult) => void> = {};
  const send = (action: VoiceAction) => {
    const id = action.kind === "accept" ? action.taskId : "";
    started.push(id);
    return new Promise<SendResult>((resolve) => (gates[id] = resolve));
  };
  const done = applyPending([accept("a"), accept("b"), accept("c")], none, send);
  await tick();
  expect(started).toEqual(["a"]);
  gates["a"]!({ kind: "failed", reason: "conflict" });
  await tick();
  expect(started).toEqual(["a", "b"]);
  gates["b"]!({ kind: "ok" });
  await tick();
  gates["c"]!({ kind: "ok" });
  expect(await done).toEqual([{ kind: "failed", reason: "conflict" }, { kind: "ok" }, { kind: "ok" }]);
});

it("turns a throw into a failure", async () => {
  expect(await applyPending([accept("a")], none, () => Promise.reject(new Error("x")))).toEqual([{ kind: "failed", reason: "error" }]);
});

describe("applyPending", () => {
  const recorded: VoiceAction = { kind: "record", choreId: "c1", choreName: "B", on: "2026-11-24", people: [["r1"]], heldBy: [], alreadyRecorded: true };

  it("sends the held write first, and only then the first action", async () => {
    const order: string[] = [];
    let release!: () => void;
    const flush = () => new Promise<void>((r) => (release = () => (order.push("flushed"), r())));
    const done = applyPending([accept("t1")], flush, async () => (order.push("sent"), { kind: "ok" }));
    await new Promise((r) => setTimeout(r));
    expect(order).toEqual([]);
    release();
    await done;
    expect(order).toEqual(["flushed", "sent"]);
  });

  it("never sends an already recorded action", async () => {
    const sent: VoiceAction[] = [];
    const results = await applyPending([recorded, accept("t1")], none, async (a) => (sent.push(a), { kind: "ok" }));
    expect(sent).toEqual([accept("t1")]);
    expect(results).toEqual([{ kind: "ok" }]);
  });
});
