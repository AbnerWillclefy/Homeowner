import { describe, expect, it } from "vitest";
import { leftLineKey } from "./leftLine";

describe("leftLineKey", () => {
  it.each([
    ["Nosso lar", "home.left"],
    ["", "home.left.unnamed"],
  ])("a Home named %j says %s", (name, key) => {
    expect(leftLineKey(name)).toBe(key);
  });
});
