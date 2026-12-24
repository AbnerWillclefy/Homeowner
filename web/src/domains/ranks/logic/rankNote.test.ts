import { describe, expect, it } from "vitest";
import type { DayView } from "../../dayplan/logic/dayView";
import { rankNoteOf } from "./rankNote";
import type { RankState } from "./rankState";

// Each state's note per day, in the order of DAYS.
const DAYS = ["tasks", "rescue", null, "before", "all-done", "rest", "nothing-proposed", "without-you", "refused", "rescue-refused"] as const satisfies readonly (DayView | null)[];
const NOTES: Record<RankState, readonly string[]> = {
  climbing: ["climbing", "climbing", "climbing", "waiting", "tomorrow", "tomorrow", "tomorrow", "tomorrow", "tomorrow", "tomorrow"],
  start: ["start", "start", "start", "waiting", "tomorrow", "tomorrow", "tomorrow", "tomorrow", "tomorrow", "tomorrow"],
  protected: ["protected", "protected", "protected", "protected", "protected", "protected", "protected", "protected", "protected", "protected"],
  max: ["max", "max", "max", "max", "max", "max", "max", "max", "max", "max"],
};
const ROWS = Object.entries(NOTES).flatMap(([state, notes]) =>
  notes.map((note, i) => [state as RankState, DAYS[i]!, note] as const),
);

describe("rankNoteOf", () => {
  it("has a row for every state on every day", () => {
    expect(ROWS).toHaveLength(4 * 10);
    expect(new Set(ROWS.map(([state, day]) => `${state} ${day}`)).size).toBe(4 * 10);
  });

  it.each(ROWS)("says, for %s on %s, the %s note", (state, day, note) => {
    expect(rankNoteOf(state, day).key).toBe(`rank.note.${note}`);
  });
});
