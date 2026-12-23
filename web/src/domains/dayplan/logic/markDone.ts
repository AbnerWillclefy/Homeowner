/** The Home's day, "YYYY-MM-DD", at `now`: the day the server counts a Completion for. Never the device's own day. */
export function homeToday(timeZone: string, now = new Date()): string {
  return now.toLocaleDateString("en-CA", { timeZone });
}

/**
 * Whether the Home's clock is at or past the Allocation time ("HH:MM"), the Allocator's own rule: with no plan by
 * then, it comes within minutes.
 */
// shortcut: read on render, with no timer, so a Today left open across the time keeps the old words until it re-reads; add one if QA reports it.
export function planTimePassed(timeZone: string, allocationTime: string, now = new Date()): boolean {
  return now.toLocaleTimeString("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }) >= allocationTime;
}

/** Who starts checked in the picker: the Task's holders who are still in the Home, in the Home's order. */
export function initialPicks(holders: string[], roster: { id: string }[]): string[] {
  return roster.filter((r) => holders.includes(r.id)).map((r) => r.id);
}

/** How many more Residents must be checked before Salvar works: the Chore takes at least `people`. Zero when it is enough. */
export function stillNeeded(people: number, picked: number): number {
  return Math.max(0, people - picked);
}
