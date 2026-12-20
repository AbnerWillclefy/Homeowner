import { describe, expect, it } from "vitest";
import { formatCount, positionText } from "./rankingText";

describe("positionText", () => {
  it.each([
    ["pt-BR", 1, "1º"],
    ["pt-BR", 312, "312º"],
    ["pt-BR", 1204, "1.204º"],
    ["en-US", 1, "1st"],
    ["en-US", 2, "2nd"],
    ["en-US", 3, "3rd"],
    ["en-US", 11, "11th"],
    ["en-US", 312, "312th"],
    ["en-US", 1204, "1,204th"],
  ])("%s %i is %s", (locale, position, expected) => {
    expect(positionText(locale, position)).toBe(expected);
  });
});

describe("formatCount", () => {
  it("groups thousands by the locale", () => {
    expect(formatCount("pt-BR", 112480)).toBe("112.480");
    expect(formatCount("en-US", 112480)).toBe("112,480");
  });
});
