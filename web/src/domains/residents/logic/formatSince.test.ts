import { describe, expect, it } from "vitest";
import { formatSince } from "./formatSince";

describe("formatSince", () => {
  it("is the month alone in the Home's current year", () => {
    expect(formatSince("2030-09-03", "2030-11-20", "pt-BR")).toBe("setembro");
    expect(formatSince("2030-09-03", "2030-11-20", "en-US")).toBe("September");
  });

  it("adds the year when it is an earlier one", () => {
    expect(formatSince("2029-09-03", "2030-01-15", "pt-BR")).toBe("setembro de 2029");
    expect(formatSince("2029-09-03", "2030-01-15", "en-US")).toBe("September 2029");
  });

  it("does not move the month with the device's zone, on the first or last day", () => {
    expect(formatSince("2030-03-31", "2030-04-01", "en-US")).toBe("March");
    expect(formatSince("2030-04-01", "2030-04-01", "en-US")).toBe("April");
  });

  it("returns what is not a date as it is", () => {
    expect(formatSince("soon", "2030-01-15", "en-US")).toBe("soon");
  });
});
