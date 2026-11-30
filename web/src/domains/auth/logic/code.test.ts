import { describe, expect, it } from "vitest";
import { CODE_LENGTH, codeBoxes, codeDigits } from "./code";

describe("codeDigits", () => {
  it("keeps the digits typed so far", () => {
    expect(codeDigits("4")).toBe("4");
    expect(codeDigits("4821")).toBe("4821");
  });

  it("takes a pasted code written with a space, a dash or trailing text", () => {
    expect(codeDigits("193 027")).toBe("193027");
    expect(codeDigits("193-027")).toBe("193027");
    expect(codeDigits("Code: 193027\n")).toBe("193027");
  });

  it("drops letters and cuts to six digits", () => {
    expect(codeDigits("12ab34")).toBe("1234");
    expect(codeDigits("12345678")).toBe("123456");
    expect(codeDigits("12345678")).toHaveLength(CODE_LENGTH);
  });

  it("is empty for nothing usable", () => {
    expect(codeDigits("")).toBe("");
    expect(codeDigits("abc")).toBe("");
  });
});

describe("codeBoxes", () => {
  it("fills the boxes left to right and leaves the rest empty", () => {
    expect(codeBoxes("48")).toEqual(["4", "8", "", "", "", ""]);
    expect(codeBoxes("")).toEqual(["", "", "", "", "", ""]);
    expect(codeBoxes("193027")).toEqual(["1", "9", "3", "0", "2", "7"]);
  });
});
