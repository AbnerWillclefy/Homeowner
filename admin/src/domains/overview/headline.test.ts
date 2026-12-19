import { describe, expect, it } from "vitest";
import {
  explanationShare,
  hasEnoughData,
  hasWorthData,
  ratioSeries,
  sampledRateDelta,
  seriesLabel,
} from "./headline";
import type { WorthCounts } from "./worth";

const zeroArm = { proposed: 0, completed: 0, refused: 0 };

function counts(over: Partial<WorthCounts> = {}): WorthCounts {
  return {
    outcome: zeroArm,
    explanations: { llm: 0, template: 0 },
    ...over,
  };
}

describe("hasEnoughData", () => {
  it("needs exactly 20 proposed Tasks: 19 is not enough data, 20 is", () => {
    expect(hasEnoughData({ proposed: 19, completed: 19, refused: 0 })).toBe(false);
    expect(hasEnoughData({ proposed: 20, completed: 10, refused: 0 })).toBe(true);
  });

  it("is not enough data with nothing proposed", () => {
    expect(hasEnoughData(zeroArm)).toBe(false);
  });
});

describe("explanationShare", () => {
  it("is LLM over LLM plus template", () => {
    expect(explanationShare({ llm: 1, template: 3 })).toEqual({ part: 1, whole: 4 });
  });
});

describe("ratioSeries", () => {
  it("gives a whole percent per day and null on a day whose denominator is 0", () => {
    const days = [
      counts({ explanations: { llm: 1, template: 3 } }),
      counts(),
      counts({ explanations: { llm: 2, template: 0 } }),
    ];
    const series = ratioSeries(days, (d) => explanationShare(d.explanations));
    expect(series).toEqual([25, null, 100]);
    expect(series.some((v) => Number.isNaN(v))).toBe(false);
  });
});

describe("sampledRateDelta", () => {
  it("shows no delta when the previous window is under the sample size", () => {
    expect(sampledRateDelta({ part: 15, whole: 30 }, { part: 1, whole: 2 }, 20)).toEqual({ type: "none" });
  });

  it("shows no delta when the current window is under the sample size", () => {
    expect(sampledRateDelta({ part: 1, whole: 2 }, { part: 15, whole: 30 }, 20)).toEqual({ type: "none" });
  });

  it("shows points when both windows are big enough, and none without a previous window", () => {
    expect(sampledRateDelta({ part: 15, whole: 20 }, { part: 10, whole: 20 }, 20)).toEqual({ type: "points", change: 25 });
    expect(sampledRateDelta({ part: 15, whole: 20 }, undefined, 20)).toEqual({ type: "none" });
  });
});

describe("hasWorthData", () => {
  it("is false for all zeros and true as soon as anything was counted", () => {
    expect(hasWorthData(counts())).toBe(false);
    expect(hasWorthData(counts({ explanations: { llm: 1, template: 0 } }))).toBe(true);
    expect(hasWorthData(counts({ outcome: { proposed: 1, completed: 0, refused: 0 } }))).toBe(true);
  });
});

describe("seriesLabel", () => {
  it("describes the first, last and highest day, and says when there is no data", () => {
    expect(seriesLabel("Share", [10, null, 30, 20])).toBe("Share, per day, last 4 days: 10% to 20%, highest 30%");
    expect(seriesLabel("Share", [null, null])).toBe("Share, per day, last 2 days: no data");
  });

  it("formats with a given function, for money", () => {
    expect(seriesLabel("Cost", [1000, 3000], (v) => `${v} micros`)).toBe(
      "Cost, per day, last 2 days: 1000 micros to 3000 micros, highest 3000 micros",
    );
  });
});
