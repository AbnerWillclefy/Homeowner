// @vitest-environment jsdom
import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestQueryClient, renderWithQueryClient, type Rendered } from "../../../shared/query/testing";
import { dayPlan, task } from "../testing/fixtures";
import { undoHarness } from "../../../shared/undo/testing";
import { useHeldWrite } from "../../../shared/undo/useUndoable";
import type { ActionResult, DayPlanResult, KeepAlive } from "../api/api";

import { hasLeftWrite } from "../logic/leftWrite";

const getDayPlan = vi.fn<() => Promise<DayPlanResult>>();
const takeTask = vi.fn<() => Promise<ActionResult>>();
const refuseTask = vi.fn<(id: string, options?: KeepAlive) => Promise<ActionResult>>();
const completeTask = vi.fn<(id: string, options?: KeepAlive) => Promise<ActionResult>>();
vi.mock("../api/api", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getDayPlan: () => getDayPlan(),
  takeTask: () => takeTask(),
  refuseTask: (id: string, options?: KeepAlive) => refuseTask(id, options),
  completeTask: (id: string, options?: KeepAlive) => completeTask(id, options),
}));

const { dayPlanKey } = await import("../api/queries");
const { useDayPlan } = await import("./useDayPlan");

const CACHED = dayPlan({ energy: 3 });
const FRESH = dayPlan({ energy: 8 });

/** Lets the query client's batched notifications (a zero-delay timer) reach React. */
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 5)));

describe("useDayPlan over the query cache", () => {
  let rendered: Rendered | undefined;
  let day!: ReturnType<typeof useDayPlan>;
  let row!: ReturnType<typeof useHeldWrite>;
  let zone: string | null = null;
  const Probe = () => {
    row = useHeldWrite();
    day = useDayPlan(zone);
    return null;
  };
  let harness = undoHarness();
  const mount = (cached = CACHED) => {
    const client = createTestQueryClient();
    client.setQueryData(dayPlanKey, cached);
    rendered = renderWithQueryClient(harness.wrap(createElement(Probe)), client);
    return client;
  };
  beforeEach(() => {
    harness = undoHarness();
    zone = null;
    getDayPlan.mockReset();
    takeTask.mockReset();
    refuseTask.mockReset();
    completeTask.mockReset();
  });
  afterEach(() => {
    rendered?.unmount();
    sessionStorage.clear();
  });

  it("shows the cached plan at once and does not read it on mount, since the launch wave already did (ADR 0016)", async () => {
    mount();
    await settle();
    expect(day.state).toEqual({ kind: "ready", plan: CACHED });
    expect(getDayPlan).not.toHaveBeenCalled();
  });

  it("shows the cached plan at once, with no loading state, while a window-focus refetch runs behind it", async () => {
    let answer!: (result: DayPlanResult) => void;
    getDayPlan.mockImplementation(() => new Promise<DayPlanResult>((resolve) => (answer = resolve)));
    const client = mount();
    void client.refetchQueries({ queryKey: dayPlanKey });
    await settle();
    expect(day.state).toEqual({ kind: "ready", plan: CACHED });
    expect(day.refreshing).toBe(true);
    answer({ kind: "ok", plan: FRESH });
    await settle();
    expect(day.state).toEqual({ kind: "ready", plan: FRESH });
    expect(day.refreshing).toBe(false);
  });

  it("keeps the cached plan, with no alert state, when the refetch fails", async () => {
    getDayPlan.mockResolvedValue({ kind: "offline" });
    const client = mount();
    await client.refetchQueries({ queryKey: dayPlanKey });
    await settle();
    expect(day.state).toEqual({ kind: "ready", plan: CACHED });
    expect(day.refreshing).toBe(false);
  });

  it("shows an action's answer without reading the plan again, and counts the change", async () => {
    getDayPlan.mockResolvedValue({ kind: "ok", plan: CACHED });
    takeTask.mockResolvedValue({ kind: "ok", plan: FRESH });
    const client = mount();
    await settle();
    expect(getDayPlan).not.toHaveBeenCalled();
    const changedBefore = day.changed;
    await act(async () => day.run("take", task("t1")));
    await settle();
    expect(getDayPlan).not.toHaveBeenCalled();
    expect(client.getQueryData(dayPlanKey)).toEqual(FRESH);
    expect(day.changed).toBe(changedBefore + 1);
  });

  it("reads the plan exactly once after a 409, and shows it", async () => {
    getDayPlan.mockResolvedValue({ kind: "ok", plan: CACHED });
    takeTask.mockResolvedValue({ kind: "conflict", code: "not_proposed" });
    const client = mount();
    await settle();
    getDayPlan.mockClear();
    getDayPlan.mockResolvedValue({ kind: "ok", plan: FRESH });
    await act(async () => day.run("take", task("t1")));
    await settle();
    expect(getDayPlan).toHaveBeenCalledTimes(1);
    expect(client.getQueryData(dayPlanKey)).toEqual(FRESH);
    expect(harness.toasts.map((t) => t.request)).toEqual([{ tone: "error", messageKey: "dayplan.conflict.not_proposed" }]);
  });

  it.each(["offline", "error"] as const)("says a failed take (%s) in a toast, which is seen wherever the page is scrolled", async (kind) => {
    takeTask.mockResolvedValue({ kind });
    mount();
    await settle();
    await act(async () => day.run("take", task("t1")));
    await settle();
    expect(harness.toasts.map((t) => t.request)).toEqual([{ tone: "error", messageKey: `dayplan.action.failed.${kind}` }]);
  });

  it("says both the conflict and the failed read when the plan cannot be read after a 409", async () => {
    takeTask.mockResolvedValue({ kind: "conflict", code: "not_in_pool" });
    getDayPlan.mockResolvedValue({ kind: "offline" });
    mount();
    await settle();
    await act(async () => day.run("take", task("t1")));
    await settle();
    expect(harness.toasts.map((t) => t.request.messageKey)).toEqual(["dayplan.conflict.not_in_pool", "dayplan.load.offline"]);
  });

  it("keeps the answer when a read that started during the action finishes after it", async () => {
    getDayPlan.mockResolvedValue({ kind: "ok", plan: CACHED });
    let answer!: (result: ActionResult) => void;
    takeTask.mockImplementation(() => new Promise<ActionResult>((resolve) => (answer = resolve)));
    const client = mount();
    await settle();
    await act(async () => day.run("take", task("t1")));
    // Window focus while the call is out: a read starts and will answer with the old plan.
    let late!: (result: DayPlanResult) => void;
    getDayPlan.mockImplementation(() => new Promise<DayPlanResult>((resolve) => (late = resolve)));
    void client.refetchQueries({ queryKey: dayPlanKey });
    await settle();
    answer({ kind: "ok", plan: FRESH });
    await settle();
    late({ kind: "ok", plan: CACHED });
    await settle();
    expect(client.getQueryData(dayPlanKey)).toEqual(FRESH);
  });

  describe("a held refuse or done (ADR 0029)", () => {
    const A = task("a");
    const WITH_A = dayPlan({ energy: 3, mine: [A, task("b")] });
    const planIds = (list: { id: string }[]) => list.map((t) => t.id);
    const shownPlan = () => (day.state.kind === "ready" ? day.state.plan : null)!;

    it("shows a refuse at once, sends nothing, and keeps the cache as the server's plan", async () => {
      const client = mount(WITH_A);
      await settle();
      await act(async () => day.run("refuse", A));
      await settle();
      expect(planIds(shownPlan().mine)).toEqual(["b"]);
      expect(planIds(shownPlan().pool)).toEqual(["a"]);
      expect(refuseTask).not.toHaveBeenCalled();
      expect(client.getQueryData(dayPlanKey)).toEqual(WITH_A);
      expect(day.acting).toBeNull();
    });

    it("keeps the held refuse over a refetch of the plan, which still has the Task as the server holds it", async () => {
      getDayPlan.mockResolvedValue({ kind: "ok", plan: WITH_A });
      const client = mount(WITH_A);
      await settle();
      await act(async () => day.run("refuse", A));
      await client.refetchQueries({ queryKey: dayPlanKey });
      await settle();
      expect(getDayPlan).toHaveBeenCalledTimes(1);
      expect(planIds(shownPlan().mine)).toEqual(["b"]);
      expect(refuseTask).not.toHaveBeenCalled();
    });

    it.each(["refuse", "done"] as const)("asks the %s Toast to close after 3 seconds", async (kind) => {
      mount(WITH_A);
      await settle();
      await act(async () => day.run(kind, A));
      expect(harness.toasts).toHaveLength(1);
      expect(harness.toasts[0]!.request.duration).toBe(3000);
    });

    it("restores the Task and sends nothing on Desfazer, even when its toast closes after", async () => {
      mount(WITH_A);
      await settle();
      await act(async () => day.run("refuse", A));
      await act(async () => harness.undo(0));
      await act(async () => harness.close(0));
      await settle();
      expect(planIds(shownPlan().mine)).toEqual(["a", "b"]);
      expect(refuseTask).not.toHaveBeenCalled();
    });

    it("lets a row undo the held done by its key, which drops the write and closes the toast", async () => {
      mount(WITH_A);
      await settle();
      await act(async () => day.run("done", A));
      expect(row.held?.key).toBe("done:a");
      await act(async () => row.undo(row.held!.id));
      await settle();
      expect(row.held).toBeNull();
      expect(harness.toasts[0]!.dismissed).toBe(true);
      expect(planIds(shownPlan().mine)).toEqual(["a", "b"]);
      expect(completeTask).not.toHaveBeenCalled();
    });

    it("sends the refuse once when the toast closes, and shows the server's answer", async () => {
      refuseTask.mockResolvedValue({ kind: "ok", plan: dayPlan({ energy: 9, mine: [task("b")], pool: [task("a")] }) });
      const client = mount(WITH_A);
      await settle();
      await act(async () => day.run("refuse", A));
      await act(async () => harness.close(0));
      await settle();
      expect(refuseTask).toHaveBeenCalledTimes(1);
      expect(refuseTask).toHaveBeenCalledWith("a", { keepalive: false });
      expect(client.getQueryData(dayPlanKey)).toMatchObject({ energy: 9 });
      expect(planIds(shownPlan().mine)).toEqual(["b"]);
    });

    it.each([
      ["refuse", refuseTask],
      ["done", completeTask],
    ] as const)("sends a held %s with keepalive when the page is hidden, so it outlives a reload", async (action, call) => {
      call.mockResolvedValue({ kind: "ok", plan: FRESH });
      mount(WITH_A);
      await settle();
      await act(async () => day.run(action, A));
      await act(async () => void window.dispatchEvent(new Event("pagehide")));
      await settle();
      expect(call.mock.calls).toEqual([["a", { keepalive: true }]]);
    });

    it("notes a write sent as the page goes until the server answers it", async () => {
      let answer!: (result: ActionResult) => void;
      completeTask.mockImplementation(() => new Promise<ActionResult>((resolve) => (answer = resolve)));
      mount(WITH_A);
      await settle();
      await act(async () => day.run("done", A));
      await act(async () => void window.dispatchEvent(new Event("pagehide")));
      expect(hasLeftWrite()).toBe(true);
      answer({ kind: "ok", plan: FRESH });
      await settle();
      expect(hasLeftWrite()).toBe(false);
    });

    it("keeps the note when the dying page sees its request fail, and notes nothing when the toast closes", async () => {
      completeTask.mockResolvedValue({ kind: "offline" });
      mount(WITH_A);
      await settle();
      await act(async () => day.run("done", A));
      await act(async () => harness.close(0));
      await settle();
      expect(hasLeftWrite()).toBe(false);
      await act(async () => day.run("done", A));
      await act(async () => void window.dispatchEvent(new Event("pagehide")));
      await settle();
      expect(hasLeftWrite()).toBe(true);
    });

    it("sends a held done without keepalive when its toast closes", async () => {
      completeTask.mockResolvedValue({ kind: "ok", plan: FRESH });
      mount(WITH_A);
      await settle();
      await act(async () => day.run("done", A));
      await act(async () => harness.close(0));
      await settle();
      expect(completeTask.mock.calls).toEqual([["a", { keepalive: false }]]);
    });

    it("shows a done as one more done today, and counts it only once the answer is written", async () => {
      completeTask.mockResolvedValue({ kind: "ok", plan: dayPlan({ mine: [task("b")] }) });
      mount(WITH_A);
      await settle();
      await act(async () => day.run("done", A));
      await settle();
      expect(planIds(shownPlan().mine)).toEqual(["b"]);
      expect(shownPlan().doneToday.map((d) => d.id)).toEqual(["a"]);
      expect(completeTask).not.toHaveBeenCalled();
    });

    it("restores the Task and says why when the send is refused with a 409, reading the plan again", async () => {
      refuseTask.mockResolvedValue({ kind: "conflict", code: "not_proposed" });
      getDayPlan.mockResolvedValue({ kind: "ok", plan: FRESH });
      const client = mount(WITH_A);
      await settle();
      await act(async () => day.run("refuse", A));
      await act(async () => harness.close(0));
      await settle();
      expect(getDayPlan).toHaveBeenCalledTimes(1);
      expect(client.getQueryData(dayPlanKey)).toEqual(FRESH);
      expect(shownPlan()).toEqual(FRESH);
      expect(harness.toasts.at(-1)?.request).toMatchObject({ tone: "error", messageKey: "dayplan.conflict.not_proposed" });
    });

    it("restores the Task and says so when the send fails offline", async () => {
      completeTask.mockResolvedValue({ kind: "offline" });
      mount(WITH_A);
      await settle();
      await act(async () => day.run("done", A));
      await act(async () => harness.close(0));
      await settle();
      expect(planIds(shownPlan().mine)).toEqual(["a", "b"]);
      expect(shownPlan().doneToday).toEqual([]);
      expect(harness.toasts.at(-1)?.request).toMatchObject({ tone: "error", messageKey: "dayplan.action.failed.offline" });
    });

    it("sends the first write when a second is held, and leaves every other card usable meanwhile", async () => {
      refuseTask.mockResolvedValue({ kind: "ok", plan: dayPlan({ mine: [task("b")], pool: [task("a")] }) });
      mount(WITH_A);
      await settle();
      await act(async () => day.run("refuse", A));
      expect(day.acting).toBeNull();
      await act(async () => day.run("done", task("b")));
      await settle();
      expect(refuseTask).toHaveBeenCalledTimes(1);
      expect(completeTask).not.toHaveBeenCalled();
    });

    it("sends a held refuse before a take, which would otherwise find the Task still proposed", async () => {
      const order: string[] = [];
      refuseTask.mockImplementation(async () => (order.push("refuse"), { kind: "ok", plan: FRESH }));
      takeTask.mockImplementation(async () => (order.push("take"), { kind: "ok", plan: FRESH }));
      mount(WITH_A);
      await settle();
      await act(async () => day.run("refuse", A));
      await act(async () => day.run("take", task("b")));
      await settle();
      expect(order).toEqual(["refuse", "take"]);
    });

    it("does not hold a take: it is sent at once", async () => {
      takeTask.mockResolvedValue({ kind: "ok", plan: FRESH });
      mount(WITH_A);
      await settle();
      await act(async () => day.run("take", task("b")));
      await settle();
      expect(takeTask).toHaveBeenCalledTimes(1);
      expect(harness.toasts).toHaveLength(0);
    });
  });

  describe("a held write near the Home's midnight", () => {
    const A = task("a");
    const WITH_A = dayPlan({ mine: [A] });
    // 23:59:50 in Sao Paulo (UTC-3); the device's zone would put midnight hours away.
    const NOW = new Date("2026-12-07T02:59:50Z");
    const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
    const advanceTo = (iso: string) => advance(new Date(iso).getTime() - Date.now());

    beforeEach(() => {
      vi.useFakeTimers({ now: NOW });
      zone = "America/Sao_Paulo";
      refuseTask.mockResolvedValue({ kind: "ok", plan: FRESH });
      completeTask.mockResolvedValue({ kind: "ok", plan: FRESH });
    });
    afterEach(() => vi.useRealTimers());

    it.each([
      ["refuse", refuseTask],
      ["done", completeTask],
    ] as const)("sends a held %s before midnight, and closes its toast", async (action, call) => {
      mount(WITH_A);
      await act(async () => day.run(action, A));
      await advance(4_000);
      expect(call).not.toHaveBeenCalled();
      await advanceTo("2026-12-07T02:59:59.900Z");
      expect(call.mock.calls).toEqual([["a", { keepalive: false }]]);
      expect(harness.toasts[0]!.dismissed).toBe(true);
    });

    it("sends nothing after a Desfazer made before then", async () => {
      mount(WITH_A);
      await act(async () => day.run("done", A));
      await advance(2_000);
      await act(async () => harness.undo(0));
      await advanceTo("2026-12-07T03:00:30Z");
      expect(completeTask).not.toHaveBeenCalled();
      expect(day.state.kind === "ready" && day.state.plan.mine).toEqual([A]);
    });

    it("counts from the tap, not from when Today opened", async () => {
      mount(WITH_A);
      await advanceTo("2026-12-07T03:00:10Z");
      await act(async () => day.run("done", A));
      await advance(10_000);
      expect(completeTask).not.toHaveBeenCalled();
    });

    it("sets no deadline while the Home's zone is unknown", async () => {
      zone = null;
      mount(WITH_A);
      await act(async () => day.run("done", A));
      await advanceTo("2026-12-07T03:00:30Z");
      expect(completeTask).not.toHaveBeenCalled();
    });
  });
});
