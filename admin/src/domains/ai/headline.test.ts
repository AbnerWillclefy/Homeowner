import { describe, expect, it } from "vitest";
import type { AiDay, AiUsage, Outcomes, ServiceDay } from "./api";
import { aiHeadline, callsOf } from "./headline";

type Part = Partial<Omit<ServiceDay, "outcomes">> & { outcomes?: Partial<Outcomes> };

function service(over: Part = {}): ServiceDay {
  const { outcomes, ...rest } = over;
  return {
    outcomes: { accepted: 0, rejected_by_referee: 0, invalid_response: 0, timeout: 0, error: 0, skipped_cap: 0, skipped_budget: 0, ...outcomes },
    latencyP50Ms: null,
    latencyMaxMs: null,
    inputTokens: 0,
    outputTokens: 0,
    estCostMicros: 0,
    uncostedCalls: 0,
    ...rest,
  };
}

const day = (n: number, explainer: Part = {}): AiDay => ({
  date: `2026-10-${String(n).padStart(2, "0")}`,
  services: { explainer: service(explainer), voice: service(), receipt: service(), chat: service(), insight: service() },
});

const shares = {
  explanationShare: {
    llm: 0,
    template: 0,
    templateReasons: { rejected_by_referee: 0, invalid_response: 0, timeout: 0, error: 0, skipped_cap: 0, skipped_budget: 0, partial: 0, notAsked: 0 },
  },
};

const usage = (days: AiDay[], previous?: { explainer?: Part }): AiUsage => ({
  range: "7d",
  from: days[0]!.date,
  to: days.at(-1)!.date,
  costIsEstimate: true,
  days,
  monthToDate: { month: "2026-10", estCostMicros: 0, uncostedCalls: 0, limitMicros: null },
  dailyCapPerHome: 3,
  ...shares,
  previous: previous && {
    from: "2026-09-24",
    to: "2026-09-30",
    services: { explainer: service(previous.explainer), voice: service(), receipt: service(), chat: service(), insight: service() },
    ...shares,
  },
});

describe("callsOf", () => {
  it("counts the non-skip outcomes", () => {
    const outcomes = { accepted: 1, rejected_by_referee: 2, invalid_response: 3, timeout: 4, error: 5, skipped_cap: 6, skipped_budget: 7 };
    expect(callsOf(service({ outcomes }))).toBe(15);
  });
});

describe("aiHeadline", () => {
  const days = [day(1, { outcomes: { accepted: 5 } }), day(2, { outcomes: { error: 1, skipped_budget: 1 } })];

  it("totals calls over the services and keeps the per-day series", () => {
    const h = aiHeadline(usage(days));
    expect(h.calls.value).toBe(6);
    expect(h.calls.series).toEqual([5, 1]);
    expect(h.calls.label).toBe("Total LLM calls, per day, last 2 days: 5 to 1, highest 5");
  });

  it("counts voice calls and failures in the headlines", () => {
    const withVoice = days.map((d) => ({ ...d, services: { ...d.services, voice: service({ outcomes: { accepted: 1, timeout: 1 } }) } }));
    const h = aiHeadline(usage(withVoice));
    expect(h.calls.value).toBe(6 + 4);
    expect(h.failure.part).toBe(aiHeadline(usage(days)).failure.part + 2);
  });

  it("counts chat calls when chat is the only service with calls", () => {
    const onlyChat = [day(1), day(2)].map((d) => ({ ...d, services: { ...d.services, chat: service({ outcomes: { accepted: 2, timeout: 1 } }) } }));
    const h = aiHeadline(usage(onlyChat, {}));
    expect(h.calls.value).toBe(6);
    expect(h.calls.series).toEqual([3, 3]);
  });

  it("counts insight calls and its cost in the headline totals", () => {
    const insight = service({ outcomes: { accepted: 2 }, estCostMicros: 900 });
    const withInsight = [day(1), day(2)].map((d) => ({ ...d, services: { ...d.services, insight } }));
    const h = aiHeadline(usage(withInsight, {}));
    expect(h.calls.value).toBe(4);
    expect(h.calls.series).toEqual([2, 2]);
  });

  it("includes insight in the previous window", () => {
    const u = usage([day(1, { outcomes: { accepted: 4 } })], {});
    u.previous!.services.insight = service({ outcomes: { accepted: 2 } });
    const without = usage([day(1, { outcomes: { accepted: 4 } })], {});
    expect(aiHeadline(u).calls.delta).not.toEqual(aiHeadline(without).calls.delta);
  });

  it("shares failures (timeout, error, cap skip) over all attempts", () => {
    const h = aiHeadline(usage(days));
    expect(h.failure.part).toBe(1);
    expect(h.failure.whole).toBe(7);
    expect(h.failure.value).toBe("14%");
    expect(h.failure.series).toEqual([0, 50]);
  });

  it("counts a day of only skips as a 100% failure share with no calls", () => {
    const h = aiHeadline(usage([day(1, { outcomes: { skipped_cap: 3 } })]));
    expect(h.calls.value).toBe(0);
    expect(h.failure.value).toBe("100%");
    expect(h.failure.series).toEqual([100]);
  });

  it("sums the explainer cost, with uncosted calls", () => {
    const h = aiHeadline(usage([day(1, { estCostMicros: 500, uncostedCalls: 1 }), day(2, { estCostMicros: 700 })]));
    expect(h.cost.explainer.micros).toBe(1_200);
    expect(h.cost.explainer.uncosted).toBe(1);
    expect(h.cost.explainer.series).toEqual([500, 700]);
  });

  it("has no NaN for an all-zero fixture", () => {
    const h = aiHeadline(usage([day(1), day(2)], {}));
    expect(h.calls.value).toBe(0);
    expect(h.failure.value).toBe("n/a");
    expect(h.failure.series).toEqual([null, null]);
    expect(h.failure.label).toBe("Failure share, per day, last 2 days: no attempts");
    expect(h.failure.delta).toEqual({ type: "none" });
    expect(JSON.stringify(h)).not.toContain("NaN");
  });

  it("compares with the previous window", () => {
    const withCost = [day(1, { outcomes: { accepted: 5 }, estCostMicros: 500 }), day(2, { outcomes: { error: 1, skipped_budget: 1 }, estCostMicros: 700 })];
    const h = aiHeadline(usage(withCost, { explainer: { outcomes: { accepted: 20 }, estCostMicros: 1_000_000 } }));
    expect(h.calls.delta).toEqual({ type: "percent", change: -70 });
    expect(h.failure.delta).toEqual({ type: "points", change: 14 });
    expect(h.cost.explainer.delta).toEqual({ type: "percent", change: -100 });
  });

  it("gives no delta when previous is missing", () => {
    const h = aiHeadline(usage(days));
    for (const d of [h.calls.delta, h.failure.delta, h.cost.explainer.delta]) {
      expect(d).toEqual({ type: "none" });
    }
  });
});
