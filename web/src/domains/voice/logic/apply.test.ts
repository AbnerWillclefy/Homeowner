import { describe, expect, it } from "vitest";
import type { VoiceAction } from "../api/api";
import { applyInOrder, applyPending, type SendResult } from "./apply";

it("starts the next send only after the previous one resolves, and a failure does not stop the rest", async () => {
  const started: string[] = [];
  const gates: Record<string, (r: SendResult) => void> = {};
  const send = (id: string) => {
    started.push(id);
    return new Promise<SendResult>((resolve) => (gates[id] = resolve));
  };
  const tick = () => new Promise((r) => setTimeout(r));
  const done = applyInOrder(["a", "b", "c"], send);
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
  expect(await applyInOrder([1], () => Promise.reject(new Error("x")))).toEqual([{ kind: "failed", reason: "error" }]);
});

describe("applyPending", () => {
  const accept: VoiceAction = { kind: "accept", taskId: "t1", choreName: "A" };
  const recorded: VoiceAction = { kind: "record", choreId: "c1", choreName: "B", on: "2026-11-24", people: [["r1"]], heldBy: [], alreadyRecorded: true };

  it("sends the held write first, and only then the first action", async () => {
    const order: string[] = [];
    let release!: () => void;
    const flush = () => new Promise<void>((r) => (release = () => (order.push("flushed"), r())));
    const done = applyPending([accept], flush, async () => (order.push("sent"), { kind: "ok" }));
    await new Promise((r) => setTimeout(r));
    expect(order).toEqual([]);
    release();
    await done;
    expect(order).toEqual(["flushed", "sent"]);
  });

  it("never sends an already recorded action", async () => {
    const sent: VoiceAction[] = [];
    const results = await applyPending([recorded, accept], () => undefined, async (a) => (sent.push(a), { kind: "ok" }));
    expect(sent).toEqual([accept]);
    expect(results).toEqual([{ kind: "ok" }]);
  });
});
