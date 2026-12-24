// A held Recusar or Concluir sent as the page goes races the reads of the page that replaces it, which may be answered
// with the plan from before the write. This note, kept for this tab only, tells the new page to read again.

const KEY = "homeowner.dayplan.leftWrite";
/** After this the launch reads cannot have raced the write. */
const FRESH_MS = 60_000;

// Storage can be blocked: then there is no note, and the next read of the plan corrects the screen.

export function noteLeftWrite(): void {
  try {
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    return;
  }
}

export function forgetLeftWrite(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    return;
  }
}

export function hasLeftWrite(): boolean {
  try {
    return Date.now() - Number(sessionStorage.getItem(KEY)) < FRESH_MS;
  } catch {
    return false;
  }
}
