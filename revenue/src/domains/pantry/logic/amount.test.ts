import { describe, expect, it } from "vitest";
import { amountLabel, kindOf } from "./amount";

describe("kindOf", () => {
  it.each([["KG", "weight"], ["kg", "weight"], [" Kg ", "weight"], ["UN", "count"], [" UN ", "count"], ["PCT", "count"], ["L", "count"], ["G", "count"], ["", "count"], ["KGS", "count"]])("%j reads as %s", (unit, kind) => {
    expect(kindOf(unit)).toBe(kind);
  });
});

describe("amountLabel", () => {
  it.each([
    [999, "weight", "pt-BR", "999 g"],
    [500, "weight", "pt-BR", "500 g"],
    [1000, "weight", "pt-BR", "1 kg"],
    [1500, "weight", "pt-BR", "1,5 kg"],
    [1500, "weight", "en", "1.5 kg"],
    [1234, "weight", "pt-BR", "1,234 kg"],
    [10_000, "weight", "pt-BR", "10 kg"],
    [1000, "count", "pt-BR", "1 un"],
    [2000, "count", "pt-BR", "2 un"],
    [2500, "count", "pt-BR", "2,5 un"],
    [2500, "count", "en", "2.5 un"],
  ] as const)("%i %s in %s is %s", (milli, kind, locale, text) => {
    expect(amountLabel(milli, kind, locale)).toBe(text);
  });

  it("uses the unit name it is given for a count", () => {
    expect(amountLabel(2000, "count", "en", "pcs")).toBe("2 pcs");
    expect(amountLabel(2000, "weight", "en", "pcs")).toBe("2 kg");
  });
});
