import { describe, expect, it } from "vitest";
import { formatWeek } from "./weekLabel";

describe("formatWeek", () => {
  it.each([
    ["pt-BR", "short", "17 a 23 de nov."],
    ["pt-BR", "long", "17 a 23 de novembro"],
    ["en-US", "short", "Nov 17 to 23"],
    ["en-US", "long", "November 17 to 23"],
  ] as const)("writes a week inside one month in %s (%s)", (locale, month, text) => {
    expect(formatWeek("2026-11-17", "2026-11-23", locale, month)).toBe(text);
  });

  it("names both months for a week across two", () => {
    expect(formatWeek("2026-11-29", "2026-12-05", "pt-BR", "short")).toBe("29 de nov. a 5 de dez.");
    expect(formatWeek("2026-11-29", "2026-12-05", "en-US", "short")).toBe("Nov 29 to Dec 5");
  });

  it("gives back a date it cannot read", () => {
    expect(formatWeek("soon", "2026-11-23", "en-US", "short")).toBe("soon to 2026-11-23");
  });
});
