import { describe, expect, it } from "vitest";
import { formatValidUntil } from "./validUntil";

describe("formatValidUntil", () => {
  it("is the day in the Home's zone, which is the day before in UTC at night there", () => {
    // 01:30 UTC on 3 December is still 2 December at 22:30 in Sao Paulo.
    expect(formatValidUntil("2030-12-03T01:30:00Z", "pt-BR", "America/Sao_Paulo")).toBe("2 de dezembro");
    expect(formatValidUntil("2030-12-03T01:30:00Z", "en-US", "UTC")).toBe("December 3");
  });

  it("returns what is not an instant as it is", () => {
    expect(formatValidUntil("soon", "pt-BR", "UTC")).toBe("soon");
  });
});
