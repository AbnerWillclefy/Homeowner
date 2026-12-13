/** The Home's day, "YYYY-MM-DD", at `now`: the day the server counts a Completion for. Never the device's own day. */
export function homeToday(timeZone: string, now = new Date()): string {
  return now.toLocaleDateString("en-CA", { timeZone });
}

/** Who starts checked in the picker: the Task's holders who are still in the Home, in the Home's order. */
export function initialPicks(holders: string[], roster: { id: string }[]): string[] {
  return roster.filter((r) => holders.includes(r.id)).map((r) => r.id);
}

/** How many more Residents must be checked before Salvar works: the Chore takes at least `people`. Zero when it is enough. */
export function stillNeeded(people: number, picked: number): number {
  return Math.max(0, people - picked);
}
