import { describe, expect, it } from "vitest";
import { checkNickname, nicknameLength, showControls } from "./nickname";

describe("checkNickname", () => {
  it.each([
    ["", "empty"],
    ["   ", "empty"],
    ["Ab", "short"],
    ["  Ab  ", "short"],
    ["Abc", "ok"],
    ["A".repeat(20), "ok"],
    ["  " + "A".repeat(20) + "  ", "ok"],
    ["A".repeat(21), "long"],
  ])("%j is %s", (raw, expected) => {
    expect(checkNickname(raw)).toBe(expected);
  });

  it("counts code points, so 20 emoji fit and 21 do not", () => {
    expect(checkNickname("😀".repeat(20))).toBe("ok");
    expect(checkNickname("😀".repeat(21))).toBe("long");
    expect(nicknameLength("😀😀")).toBe(2);
  });
});

describe("showControls", () => {
  it("draws a control character as a box and leaves the rest", () => {
    expect(showControls("Abner\u0007")).toBe("Abner□");
    expect(showControls("Zé do Rodo")).toBe("Zé do Rodo");
  });
});
