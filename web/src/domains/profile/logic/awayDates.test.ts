import { describe, expect, it } from "vitest";
import { shortDate } from "./awayDates";

describe("shortDate", () => {
  it("writes day then month in pt-BR and month then day in English", () => {
    expect(shortDate("2026-12-02", "pt-BR")).toBe("02/12");
    expect(shortDate("2026-12-02", "en-US")).toBe("12/02");
  });
});
