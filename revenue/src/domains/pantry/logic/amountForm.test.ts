import { describe, expect, it } from "vitest";
import { amountInput, amountToMilli, MAX_AMOUNT_MILLI } from "./amountForm";

describe("amountInput", () => {
  it.each([
    ["grams for weight", 500, "weight", "500"],
    ["a kilo and a half is still grams", 1500, "weight", "1500"],
    ["whole units for count", 2000, "count", "2"],
    ["a fractional count rounds to a whole unit", 2400, "count", "2"],
    ["empty for a purchase missing its weight", null, "weight", ""],
    ["empty for a count that rounds to nothing", 400, "count", ""],
    ["empty with no kind", 500, null, ""],
  ] as const)("%s", (_name, milli, kind, expected) => {
    expect(amountInput(milli, kind)).toBe(expected);
  });
});

describe("amountToMilli", () => {
  it.each([
    ["grams are sent as they are", "500", "weight", { milli: 500 }],
    ["units are sent times 1000", "2", "count", { milli: 2000 }],
    ["spaces around it are ignored", " 450 ", "weight", { milli: 450 }],
    ["the cap itself is allowed", String(MAX_AMOUNT_MILLI), "weight", { milli: MAX_AMOUNT_MILLI }],
    ["empty", "", "weight", { code: "invalid" }],
    ["zero", "0", "weight", { code: "invalid" }],
    ["a decimal", "1,5", "weight", { code: "invalid" }],
    ["a dotted decimal", "1.5", "count", { code: "invalid" }],
    ["a negative", "-3", "count", { code: "invalid" }],
    ["text", "abc", "weight", { code: "invalid" }],
    ["over the cap in grams", String(MAX_AMOUNT_MILLI + 1), "weight", { code: "too_big" }],
    ["over the cap in units", String(MAX_AMOUNT_MILLI / 1000 + 1), "count", { code: "too_big" }],
    ["so large it is not a safe integer", "9".repeat(20), "weight", { code: "too_big" }],
  ] as const)("%s", (_name, text, kind, expected) => {
    expect(amountToMilli(text, kind)).toEqual(expected);
  });
});
