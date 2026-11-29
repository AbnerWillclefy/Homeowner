import { describe, expect, it } from "vitest";
import type { Home } from "../api/api";
import { draftOf, isDirty, settingsOfDraft } from "./settingsDraft";

const home: Home = { id: "h", name: "Nosso lar", timezone: "America/Sao_Paulo", allocationTime: "07:00" };

describe("isDirty", () => {
  it("is false for a draft taken from the Home, so Salvar is off", () => {
    expect(isDirty(home, draftOf(home))).toBe(false);
  });

  it.each([
    ["name", { name: "Casa" }],
    ["timezone", { timezone: "Europe/Lisbon" }],
    ["time", { allocationTime: "07:15" }],
  ])("is true when the %s differs", (_field, change) => {
    expect(isDirty(home, { ...draftOf(home), ...change })).toBe(true);
  });

  it("ignores spaces around the name, and a Home with no name stays clean", () => {
    expect(isDirty(home, { ...draftOf(home), name: "  Nosso lar " })).toBe(false);
    expect(isDirty({ ...home, name: "" }, { ...draftOf(home), name: " " })).toBe(false);
  });
});

describe("settingsOfDraft", () => {
  it("trims the name", () => {
    expect(settingsOfDraft({ ...draftOf(home), name: "  Casa " }).name).toBe("Casa");
  });
});
