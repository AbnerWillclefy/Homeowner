// The start choice not yet answered, kept on the device so a reload or an app update does not lose it (#1430).
// Every storage failure is silent: the choice then lives for this session only.

const STORAGE_KEY = "homeowner.startChoice";
/** After a day the daily plan has come out, so there is nothing left to choose. */
const LASTS_MS = 24 * 60 * 60 * 1000;

export interface PendingStartChoice {
  user: string;
  /** The Home it is about, once one has been read. */
  home?: string;
  /** When it became due, epoch milliseconds. */
  at: number;
}

type ChoiceStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function newStartChoice(user: string, now = Date.now()): PendingStartChoice {
  return { user, at: now };
}

/** The choice stored for this User, or null. */
export function readStartChoice(user: string | null, storage?: ChoiceStorage): PendingStartChoice | null {
  try {
    const value: unknown = JSON.parse((storage ?? localStorage).getItem(STORAGE_KEY) ?? "null");
    if (typeof value !== "object" || value === null) return null;
    const stored = value as Record<string, unknown>;
    if (stored["user"] !== user || typeof stored["at"] !== "number") return null;
    const home = stored["home"];
    if (home !== undefined && typeof home !== "string") return null;
    return { user: stored["user"] as string, at: stored["at"], ...(home !== undefined && { home }) };
  } catch {
    return null;
  }
}

export function writeStartChoice(choice: PendingStartChoice | null, storage?: ChoiceStorage): void {
  if (choice === null) return clearStartChoice(storage);
  try {
    (storage ?? localStorage).setItem(STORAGE_KEY, JSON.stringify(choice));
  } catch {
    // Not persisted; the choice still shows in this session.
  }
}

/** Answered, or signed out. */
export function clearStartChoice(storage?: ChoiceStorage): void {
  try {
    (storage ?? localStorage).removeItem(STORAGE_KEY);
  } catch {
    // Nothing to forget, or it cannot be; it expires in a day.
  }
}

/**
 * The choice as it stands now in the Home on screen (null while it is read): null a day later or in another Home,
 * tied to the Home the first time one is seen, else the same object.
 */
export function settleStartChoice(choice: PendingStartChoice | null, homeId: string | null, now = Date.now()): PendingStartChoice | null {
  if (choice === null || now - choice.at >= LASTS_MS) return null;
  if (homeId === null || choice.home === homeId) return choice;
  return choice.home === undefined ? { ...choice, home: homeId } : null;
}
