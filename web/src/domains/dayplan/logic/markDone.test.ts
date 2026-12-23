import { describe, expect, it } from "vitest";
import { homeToday, initialPicks, planTimePassed, stillNeeded } from "./markDone";

describe("planTimePassed", () => {
  // Fortaleza is UTC-3 all year, so each instant below is three hours after the Home's clock.
  it.each([
    ["06:59 in the Home", "2030-01-15T09:59:00Z", false],
    ["07:00, the Allocation time itself", "2030-01-15T10:00:00Z", true],
    ["14:50", "2030-01-15T17:50:00Z", true],
    ["23:59", "2030-01-16T02:59:00Z", true],
    ["23:00, already tomorrow in UTC", "2030-01-16T02:00:00Z", true],
    ["00:30, the new day in the Home", "2030-01-16T03:30:00Z", false],
  ])("at %s", (_, instant, passed) => {
    expect(planTimePassed("America/Fortaleza", "07:00", new Date(instant))).toBe(passed);
  });
});

describe("homeToday", () => {
  // 02:30 UTC on the 16th is still the 15th in São Paulo and already the 16th in Tokyo.
  const now = new Date("2030-01-16T02:30:00Z");

  it("is the day in the Home's zone, not the device's", () => {
    expect(homeToday("America/Sao_Paulo", now)).toBe("2030-01-15");
    expect(homeToday("Asia/Tokyo", now)).toBe("2030-01-16");
  });

  it("reads the clock again on each call", () => {
    expect(homeToday("America/Sao_Paulo", new Date("2030-01-16T03:00:00Z"))).toBe("2030-01-16");
  });
});

describe("initialPicks", () => {
  const roster = [{ id: "a" }, { id: "b" }, { id: "c" }];

  it("checks the holders in the Home's order", () => {
    expect(initialPicks(["b", "a"], roster)).toEqual(["a", "b"]);
  });

  it("leaves out a holder who left the Home", () => {
    expect(initialPicks(["gone", "c"], roster)).toEqual(["c"]);
  });

  it("checks nobody when there are no holders", () => {
    expect(initialPicks([], roster)).toEqual([]);
  });
});

describe("stillNeeded", () => {
  it.each([
    [1, 0, 1],
    [1, 1, 0],
    [1, 3, 0],
    [2, 1, 1],
    [2, 2, 0],
  ])("a Chore for %i with %i checked needs %i more", (people, picked, need) => {
    expect(stillNeeded(people, picked)).toBe(need);
  });
});
