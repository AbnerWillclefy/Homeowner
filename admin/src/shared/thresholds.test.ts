import { describe, expect, it } from "vitest";
import { MIN_PROPOSED, monthStatus } from "./thresholds";

describe("minimum sample", () => {
  it("names the minimum", () => {
    expect(MIN_PROPOSED).toBe(20);
  });
});

describe("monthStatus (warn above 80% of the limit, bad above 100%)", () => {
  const limit = 25_000_000;
  it("is ok at 80% and below", () => {
    expect(monthStatus(0, limit).state).toBe("ok");
    expect(monthStatus(20_000_000, limit).state).toBe("ok");
  });
  it("is warn just above 80% and still at 100%", () => {
    expect(monthStatus(20_000_001, limit).state).toBe("warn");
    expect(monthStatus(25_000_000, limit).state).toBe("warn");
  });
  it("is bad just above 100%", () => {
    expect(monthStatus(25_000_001, limit).state).toBe("bad");
  });
  it("is neutral No limit set when there is no limit", () => {
    expect(monthStatus(99_000_000, null)).toEqual({ state: "neutral", label: "No limit set" });
    expect(monthStatus(1, 0)).toEqual({ state: "neutral", label: "No limit set" });
  });
});
