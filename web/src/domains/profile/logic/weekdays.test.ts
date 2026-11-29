import { describe, expect, it } from "vitest";
import { DISPLAY_WEEKDAYS, weekdayLabel, weekdayTitle } from "./weekdays";

describe("DISPLAY_WEEKDAYS", () => {
  it("is the ISO week: Monday first, Sunday last", () => {
    expect(DISPLAY_WEEKDAYS).toEqual([
      "monday",
      "tuesday",
      "wednesday",
      "thursday",
      "friday",
      "saturday",
      "sunday",
    ]);
  });
});

describe("weekdayLabel", () => {
  it("names the day in the locale", () => {
    expect(weekdayLabel("monday", "en-US")).toBe("Monday");
    expect(weekdayLabel("sunday", "en-US")).toBe("Sunday");
    expect(weekdayLabel("monday", "pt-BR")).toBe("segunda-feira");
    expect(weekdayLabel("saturday", "pt-BR")).toBe("sábado");
  });
});

describe("weekdayLabel, short", () => {
  it("abbreviates the weekday the way the locale does", () => {
    expect(weekdayLabel("monday", "en-US", "short")).toBe("Mon");
    expect(weekdayLabel("wednesday", "pt-BR", "short")).toBe("qua.");
  });
});

describe("weekdayTitle", () => {
  it.each([
    ["monday", "pt-BR", "segunda"],
    ["friday", "pt-BR", "sexta"],
    ["saturday", "pt-BR", "sábado"],
    ["monday", "en-US", "Monday"],
  ] as const)("writes %s in %s as %s", (day, locale, text) => {
    expect(weekdayTitle(day, locale)).toBe(text);
  });
});
