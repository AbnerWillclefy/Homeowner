import { describe, expect, it } from "vitest";
import { correctionBody, residentChoiceProblem, undoBody } from "./correction";

const before = { completedAt: "2026-05-01T12:00:00.000Z", residentIds: ["a", "b"] };

describe("correctionBody", () => {
  it("sends only the time when only the time changed", () => {
    expect(correctionBody(before, { completedAt: "2026-05-01T13:00:00.000Z", residentIds: ["a", "b"] })).toEqual({ completedAt: "2026-05-01T13:00:00.000Z" });
  });
  it("sends only the Residents when only they changed", () => {
    expect(correctionBody(before, { completedAt: before.completedAt, residentIds: ["a", "c"] })).toEqual({ residentIds: ["a", "c"] });
  });
  it("sends both when both changed", () => {
    expect(correctionBody(before, { completedAt: "2026-05-01T13:00:00.000Z", residentIds: ["c", "b"] })).toEqual({ completedAt: "2026-05-01T13:00:00.000Z", residentIds: ["c", "b"] });
  });
  it("is null when nothing changed", () => {
    expect(correctionBody(before, { ...before })).toBeNull();
  });
  it("ignores the order of the Residents", () => {
    expect(correctionBody(before, { completedAt: before.completedAt, residentIds: ["b", "a"] })).toBeNull();
  });
  it("compares instants, not spellings", () => {
    expect(correctionBody(before, { completedAt: "2026-05-01T12:00:00Z", residentIds: ["a", "b"] })).toBeNull();
  });
});

describe("undoBody", () => {
  it("writes back only the time after a time-only edit", () => {
    expect(undoBody(before, { completedAt: "2026-05-01T13:00:00.000Z" })).toEqual({ completedAt: before.completedAt });
  });
  it("writes back only the Residents after a Residents-only edit", () => {
    expect(undoBody(before, { residentIds: ["c"] })).toEqual({ residentIds: ["a", "b"] });
  });
  it("writes back both after a double edit", () => {
    expect(undoBody(before, { completedAt: "x", residentIds: ["c"] })).toEqual(before);
  });
});

describe("residentChoiceProblem", () => {
  it.each([
    [0, 1, "wrong_count"],
    [2, 1, "wrong_count"],
    [1, 1, null],
    [1, 2, "wrong_count"],
    [3, 2, "wrong_count"],
    [2, 2, null],
  ] as const)("%i selected for %i people", (selected, people, expected) => {
    expect(residentChoiceProblem(selected, people)).toBe(expected);
  });
});
