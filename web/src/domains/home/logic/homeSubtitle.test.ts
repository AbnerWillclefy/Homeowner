import { describe, expect, it } from "vitest";
import { zoneCity } from "./homeSubtitle";

describe("zoneCity", () => {
  it("is the last segment with spaces", () => {
    expect(zoneCity("America/Sao_Paulo")).toBe("Sao Paulo");
    expect(zoneCity("America/Argentina/Buenos_Aires")).toBe("Buenos Aires");
  });
  it("is the whole zone when it has no slash", () => {
    expect(zoneCity("UTC")).toBe("UTC");
  });
});
