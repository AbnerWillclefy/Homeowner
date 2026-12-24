import { describe, expect, it, vi } from "vitest";
import { addMonths, formatDay, monthFromParam, monthLabel, saoPauloDay, saoPauloToday } from "./month";

describe("month helpers", () => {
  it("reads the day in São Paulo, not the device's", () => {
    expect(saoPauloDay(new Date("2026-12-01T02:00:00Z"))).toBe("2026-11-30");
    expect(saoPauloDay(new Date("2026-12-01T03:00:00Z"))).toBe("2026-12-01");
  });
  it("takes today from the clock when asked, not from when it was loaded", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-01T02:00:00Z"));
    expect(saoPauloToday()).toBe("2026-11-30");
    vi.setSystemTime(new Date("2026-12-01T03:00:00Z"));
    expect(saoPauloToday()).toBe("2026-12-01");
    vi.useRealTimers();
  });
  it("adds months across years", () => {
    expect(addMonths("2026-01", -1)).toBe("2025-12");
    expect(addMonths("2026-11", 2)).toBe("2027-01");
  });
  it("falls back to this month for a future or malformed month", () => {
    expect(monthFromParam("2026-09", "2026-11")).toBe("2026-09");
    for (const bad of ["2027-01", "2026-13", "nov", "", null]) expect(monthFromParam(bad, "2026-11")).toBe("2026-11");
  });
  it("capitalises the month name", () => {
    expect(monthLabel("2026-11", "pt-BR")).toBe("Novembro de 2026");
    expect(monthLabel("2026-11", "en")).toBe("November 2026");
  });
  it("writes a due date as day and month", () => expect(formatDay("2030-01-05", "en")).toBe("Jan 5"));
});
