import { describe, expect, it } from "vitest";
import type { HistoryEntry, HistoryPage, HistoryResident } from "../api/api";
import { groupHistory, residentsLine } from "./history";

const entry = (id: string, completedOn: string, residents: HistoryResident[] = []): HistoryEntry => ({
  id,
  choreId: "c",
  choreName: "Lavar a louça",
  category: "kitchen",
  completedAt: `${completedOn}T12:00:00Z`,
  completedOn,
  residents,
  editable: true,
});
const page = (entries: HistoryEntry[], next: string | null = null): HistoryPage => ({ date: "2030-01-15", entries, next });
const ids = (groups: ReturnType<typeof groupHistory>) => groups.map((g) => [g.day, g.entries.map((e) => e.id)]);

describe("groupHistory", () => {
  it("makes one group of a day that spans two pages", () => {
    const groups = groupHistory([page([entry("a", "2030-01-15"), entry("b", "2030-01-14")], "n"), page([entry("c", "2030-01-14"), entry("d", "2030-01-13")])]);
    expect(ids(groups)).toEqual([
      ["2030-01-15", ["a"]],
      ["2030-01-14", ["b", "c"]],
      ["2030-01-13", ["d"]],
    ]);
  });

  it("makes one group of a day interleaved with another, and keeps first-seen order", () => {
    const groups = groupHistory([page([entry("a", "2030-01-15"), entry("b", "2030-01-14"), entry("c", "2030-01-15"), entry("d", "2030-01-14")])]);
    expect(ids(groups)).toEqual([
      ["2030-01-15", ["a", "c"]],
      ["2030-01-14", ["b", "d"]],
    ]);
  });

  it("is empty for no pages and for an empty page", () => {
    expect(groupHistory([])).toEqual([]);
    expect(groupHistory([page([])])).toEqual([]);
  });
});

describe("residentsLine", () => {
  const t = (key: string) => (key === "history.unnamed" ? "Quem fez saiu do lar" : key);
  const person = (name: string): HistoryResident => ({ id: name, name, photoUrl: null, initials: "", avatarTone: "" });

  it("says the unnamed text for nobody", () => {
    expect(residentsLine(t, "pt-BR", [])).toBe("Quem fez saiu do lar");
  });

  it("names one Resident", () => {
    expect(residentsLine(t, "pt-BR", [person("Ana")])).toBe("Ana");
  });

  it("joins two names with the locale's word", () => {
    expect(residentsLine(t, "pt-BR", [person("Ana"), person("Abner")])).toBe("Ana e Abner");
    expect(residentsLine(t, "en-US", [person("Ana"), person("Abner")])).toBe("Ana and Abner");
  });
});
