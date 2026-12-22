export type FlowNotice = "rating" | "already-here";

export type DialogName = "join" | "start-choice";

/**
 * The one dialog to show over Today, and only on Today. A pending Invite comes first, then the start choice, held
 * back while the rating page is showing (the Shell draws that page instead of the tabs, so it is no dialog) and
 * until the Home is known to have Chores: planning an empty Home would store today's plan with nothing in it.
 * Nothing pending gives null: Today never asks anything of the Resident on its own.
 */
export function dialogToShow(state: {
  onToday: boolean;
  inviteToken: string | null;
  after: FlowNotice | null;
  choosing: boolean;
  /** From `useNoChores`: null while the Chores are still being read. */
  noChores: boolean | null;
}): DialogName | null {
  if (!state.onToday) return null;
  if (state.inviteToken !== null) return "join";
  if (state.after === "rating") return null;
  if (state.choosing && state.noChores === false) return "start-choice";
  return null;
}
