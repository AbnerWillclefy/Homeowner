import { describe, expect, it } from "vitest";
import { dialogToShow, type FlowNotice } from "./dialogToShow";

type Input = Parameters<typeof dialogToShow>[0];

/** A quiet launch on Today: nothing pending. */
const base: Input = {
  onToday: true,
  inviteToken: null,
  after: null,
  choosing: false,
  noChores: false,
};
const withState = (changes: Partial<Input>): Input => ({ ...base, ...changes });

describe("dialogToShow", () => {
  it("shows nothing when nothing is pending", () => {
    expect(dialogToShow(base)).toBeNull();
  });

  it("never asks for a Check-in, whatever an old caller still holds", () => {
    const stale = { ...base, checkIn: { date: "2030-01-15", checkedIn: false }, checkInDismissedFor: null } as Input;
    expect(dialogToShow(stale)).toBeNull();
    expect(dialogToShow({ ...stale, after: "already-here" })).toBeNull();
  });

  it("does not make a dialog of the already-here notice", () => {
    expect(dialogToShow(withState({ after: "already-here" }))).toBeNull();
  });

  it("shows the start choice after the already-here notice", () => {
    expect(dialogToShow(withState({ after: "already-here", choosing: true }))).toBe("start-choice");
  });

  it("shows the start choice alone", () => {
    expect(dialogToShow(withState({ choosing: true }))).toBe("start-choice");
  });

  it("holds the start choice back while the Home has no Chores", () => {
    expect(dialogToShow(withState({ choosing: true, noChores: true }))).toBeNull();
  });

  it("holds the start choice back while the Chores are being read, so it never flashes", () => {
    expect(dialogToShow(withState({ choosing: true, noChores: null }))).toBeNull();
  });

  it("shows no dialog after a join: the rating is a page, which the Shell draws instead of the tabs", () => {
    expect(dialogToShow(withState({ after: "rating" }))).toBeNull();
  });

  it("holds the start choice back while the rating page shows", () => {
    expect(dialogToShow(withState({ after: "rating", choosing: true }))).toBeNull();
  });

  it.each<[FlowNotice | null, boolean]>([
    [null, false],
    [null, true],
    ["rating", false],
    ["rating", true],
    ["already-here", false],
    ["already-here", true],
  ])("shows join first with a pending Invite (after %s, choosing %s)", (after, choosing) => {
    expect(dialogToShow(withState({ inviteToken: "abc", after, choosing }))).toBe("join");
  });

  it("shows no session dialog off Today either", () => {
    expect(dialogToShow(withState({ onToday: false, inviteToken: "abc", after: "rating", choosing: true }))).toBeNull();
  });
});
