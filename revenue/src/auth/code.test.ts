import { describe, expect, it } from "vitest";
import { codeDigits } from "./code";

describe("codeDigits", () => {
  it.each([
    ["193 027", "193027"],
    [" 193027 ", "193027"],
    ["19a3-027", "193027"],
    ["1930279", "193027"],
    ["", ""],
  ])("%j gives %j", (raw, digits) => expect(codeDigits(raw)).toBe(digits));
});
