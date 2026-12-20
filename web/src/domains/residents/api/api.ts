import { authedRequest, errorCode } from "../../auth/api/client";
import { isTier, type Tier } from "../../ranks/api/api";

/** One Resident of the signed-in User's Home, as `GET /home/residents` lists them. Never carries an email or a user id. */
export interface Resident {
  /** The id the Day Plan uses for a Resident. */
  id: string;
  /** True for the caller's own row. */
  you: boolean;
  /** The shown name: the display name, else the API's stand-in. */
  name: string;
  photoUrl: string | null;
  /** The letters of the initials Avatar, decided by the API. */
  initials: string;
  /** The pastel of the initials Avatar, as a Category id (kitchen, bathroom, ...). */
  avatarTone: string;
  /** Their Tier, never their Points. Null from an API that does not send it: no frame. */
  tier: Tier | null;
  /** The current Streak, in days. Not shown any more; goes with #1171. */
  streak: number;
  /** How many Tasks they completed today. */
  doneToday: number;
}

export type ResidentsResult =
  | { kind: "ok"; /** Today in the Home's time zone, YYYY-MM-DD. */ date: string; residents: Resident[] }
  /** 404: the User has no Home. */
  | { kind: "none" }
  | { kind: "not-signed-in" }
  | { kind: "offline" }
  | { kind: "error" };

const count = (value: unknown): number => (typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : 0);

/** A row the app cannot use is dropped, so one bad row never hides the others. A missing photoUrl is null. */
function parseResident(row: unknown): Resident | null {
  if (typeof row !== "object" || row === null) return null;
  const { id, you, name, photoUrl, initials, avatarTone, streak, doneToday, tier } = row as Record<string, unknown>;
  if (typeof id !== "string" || typeof name !== "string" || typeof you !== "boolean") return null;
  return {
    id,
    you,
    name,
    photoUrl: typeof photoUrl === "string" && photoUrl !== "" ? photoUrl : null,
    initials: typeof initials === "string" ? initials : "",
    avatarTone: typeof avatarTone === "string" ? avatarTone : "",
    tier: isTier(tier) ? tier : null,
    streak: count(streak),
    doneToday: count(doneToday),
  };
}

/** Reads `GET /home/residents`. */
export async function getResidents(): Promise<ResidentsResult> {
  try {
    const result = await authedRequest({ url: "/home/residents" });
    if (result.kind === "not-signed-in") return result;
    const { status } = result.response;
    if (status === 404) return { kind: "none" };
    if (status !== 200) return { kind: "error" };
    const body: unknown = result.response.data;
    if (!isRecord(body) || typeof body.date !== "string" || !Array.isArray(body.residents)) return { kind: "error" };
    const residents = body.residents.map(parseResident).filter((resident): resident is Resident => resident !== null);
    return { kind: "ok", date: body.date, residents };
  } catch {
    return { kind: "offline" };
  }
}

/** The other Resident on a two-person Completion. */
interface Partner {
  id: string;
  name: string;
}

/** One Completion on a Resident's page: a record, never something to act on. */
export interface ResidentCompletion {
  id: string;
  choreName: string;
  /** The Category id, or "" when the API did not send one; `choreCategory` turns it into "other". */
  category: string;
  /** The instant, RFC 3339 (UTC). */
  completedAt: string;
  with: Partner[];
}

/** The Completions of one local day of the Home, oldest first. */
export interface ResidentDay {
  /** The Home's local date, YYYY-MM-DD. */
  date: string;
  completions: ResidentCompletion[];
}

/** `GET /home/residents/{id}`: one Resident, their Streak, the day they joined and their last 30 days. */
export interface ResidentDetail {
  /** Today in the Home's time zone, YYYY-MM-DD: the day the headings are counted from. */
  date: string;
  /** The Home-local date the Resident joined, YYYY-MM-DD. */
  joinedAt: string;
  id: string;
  you: boolean;
  name: string;
  photoUrl: string | null;
  initials: string;
  avatarTone: string;
  /** Their Tier, never their Points. Null from an API that does not send it. */
  tier: Tier | null;
  streak: number;
  doneLast30Days: number;
  /** The Completions of the last 7 local days, the count the Resident page shows. */
  doneLast7Days: number;
  /** Only the days that have Completions, newest first. */
  days: ResidentDay[];
}

export type ResidentResult =
  | { kind: "ok"; resident: ResidentDetail }
  /** 404 `resident not found`: unknown, left, another Home or a malformed id; all read the same. */
  | { kind: "not-found" }
  /** 404 `no home`: the User has no Home. */
  | { kind: "none" }
  | { kind: "not-signed-in" }
  | { kind: "offline" }
  | { kind: "error" };

const isCount = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

function parseAll<T>(values: unknown[], parse: (value: unknown) => T | null): T[] | null {
  const parsed: T[] = [];
  for (const value of values) {
    const item = parse(value);
    if (item === null) return null;
    parsed.push(item);
  }
  return parsed;
}

function parsePartner(value: unknown): Partner | null {
  if (!isRecord(value) || typeof value.id !== "string" || typeof value.name !== "string") return null;
  return { id: value.id, name: value.name };
}

function parseCompletion(value: unknown): ResidentCompletion | null {
  if (!isRecord(value)) return null;
  const { id, choreName, category, completedAt, with: partners } = value;
  if (typeof id !== "string" || typeof choreName !== "string") return null;
  if (typeof completedAt !== "string" || Number.isNaN(Date.parse(completedAt))) return null;
  if (!Array.isArray(partners)) return null;
  const parsed = parseAll(partners, parsePartner);
  if (parsed === null) return null;
  return { id, choreName, category: typeof category === "string" ? category : "", completedAt, with: parsed };
}

function parseDay(value: unknown): ResidentDay | null {
  if (!isRecord(value) || typeof value.date !== "string" || !Array.isArray(value.completions)) return null;
  const completions = parseAll(value.completions, parseCompletion);
  if (completions === null) return null;
  return { date: value.date, completions };
}

/** Strict: a page built on a half-understood answer would mislead, so anything off is an error with Retry. */
function parseDetail(body: unknown): ResidentDetail | null {
  if (!isRecord(body)) return null;
  const { date, joinedAt, id, you, name, photoUrl, initials, avatarTone, streak, doneLast30Days, doneLast7Days, days, tier } = body;
  if (typeof date !== "string" || typeof id !== "string" || typeof name !== "string" || typeof you !== "boolean") return null;
  if (typeof joinedAt !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(joinedAt)) return null;
  if (!isCount(streak) || !isCount(doneLast30Days) || !isCount(doneLast7Days) || !Array.isArray(days)) return null;
  const parsedDays = parseAll(days, parseDay);
  if (parsedDays === null) return null;
  return {
    date,
    joinedAt,
    id,
    you,
    name,
    photoUrl: typeof photoUrl === "string" && photoUrl !== "" ? photoUrl : null,
    initials: typeof initials === "string" ? initials : "",
    avatarTone: typeof avatarTone === "string" ? avatarTone : "",
    tier: isTier(tier) ? tier : null,
    streak,
    doneLast30Days,
    doneLast7Days,
    days: parsedDays,
  };
}

/** Reads `GET /home/residents/{id}`. The two 404s are told apart by the API's `error` code. */
export async function getResident(id: string): Promise<ResidentResult> {
  try {
    const result = await authedRequest({ url: `/home/residents/${encodeURIComponent(id)}` });
    if (result.kind === "not-signed-in") return result;
    const { response } = result;
    if (response.status === 404) return errorCode(response) === "no home" ? { kind: "none" } : { kind: "not-found" };
    if (response.status !== 200) return { kind: "error" };
    const resident = parseDetail(response.data);
    return resident === null ? { kind: "error" } : { kind: "ok", resident };
  } catch {
    return { kind: "offline" };
  }
}

/** The codes `PATCH /home/completions/{id}` refuses with (backend/internal/residents/move.go). */
/** @internal used only by tests or e2e/ */
export const MOVE_REJECTIONS = [
  "in_future",
  "too_old",
  "before_task",
  "invalid_completed_at",
  "wrong_resident_count",
  "not_a_resident",
  "nothing_to_change",
] as const;
export type MoveRejection = (typeof MOVE_REJECTIONS)[number];

export type MoveResult =
  /** The caller's own detail, with the Completion on the day the server counted it for. */
  | { kind: "ok"; resident: ResidentDetail }
  | { kind: "rejected"; code: MoveRejection }
  /** 404 `completion not found`. */
  | { kind: "not-found" }
  /** 404 `no home`. */
  | { kind: "none" }
  | { kind: "not-signed-in" }
  | { kind: "offline" }
  | { kind: "error" };

const isRejection = (code: string | null): code is MoveRejection => MOVE_REJECTIONS.some((known) => known === code);

/** What a correction changes: the time (RFC 3339), who did it, or both. The server decides the day. */
export interface CorrectionBody {
  completedAt?: string;
  residentIds?: string[];
}

/** Corrects a Completion of the Home: its time, its Residents or both, in one request. */
export async function correctCompletion(id: string, body: CorrectionBody): Promise<MoveResult> {
  try {
    const result = await authedRequest({ url: `/home/completions/${encodeURIComponent(id)}`, method: "PATCH", data: body });
    if (result.kind === "not-signed-in") return result;
    const { response } = result;
    const code = errorCode(response);
    if (response.status === 404) return code === "no home" ? { kind: "none" } : { kind: "not-found" };
    if (response.status === 400 || response.status === 409) return isRejection(code) ? { kind: "rejected", code } : { kind: "error" };
    if (response.status !== 200) return { kind: "error" };
    const resident = parseDetail(response.data);
    return resident === null ? { kind: "error" } : { kind: "ok", resident };
  } catch {
    return { kind: "offline" };
  }
}

/** A Resident named on a history entry: enough for a name and a face. */
export interface HistoryResident {
  id: string;
  name: string;
  photoUrl: string | null;
  initials: string;
  avatarTone: string;
}

/** One Completion of the Home's history, as `GET /home/completions` lists it. */
export interface HistoryEntry {
  id: string;
  choreId: string;
  choreName: string;
  /** The Category id, or "" when the API did not send one; `choreCategory` turns it into "other". */
  category: string;
  /** The instant, RFC 3339 (UTC). */
  completedAt: string;
  /** The Home-local date, YYYY-MM-DD: the group the entry belongs to. */
  completedOn: string;
  /** Who is named on it; [] when everyone left. */
  residents: HistoryResident[];
  /** True while it is within the 30 days a Completion can be corrected. */
  editable: boolean;
}

/** One page of the history, newest first. */
export interface HistoryPage {
  /** Today in the Home's time zone, YYYY-MM-DD. */
  date: string;
  entries: HistoryEntry[];
  /** The cursor of the next page, or null on the last one. */
  next: string | null;
}

/** What narrows the history: a Resident id, a Category id, a Chore id, and `before`, the cursor of a page. */
export interface HistoryParams {
  resident?: string;
  category?: string;
  chore?: string;
  before?: string;
}

export type HistoryResult =
  | ({ kind: "ok" } & HistoryPage)
  /** 404: the User has no Home. */
  | { kind: "none" }
  | { kind: "not-signed-in" }
  | { kind: "offline" }
  | { kind: "error" };

function parseHistoryResident(value: unknown): HistoryResident | null {
  if (!isRecord(value) || typeof value.id !== "string" || typeof value.name !== "string") return null;
  const { id, name, photoUrl, initials, avatarTone } = value;
  return {
    id,
    name,
    photoUrl: typeof photoUrl === "string" && photoUrl !== "" ? photoUrl : null,
    initials: typeof initials === "string" ? initials : "",
    avatarTone: typeof avatarTone === "string" ? avatarTone : "",
  };
}

function parseHistoryEntry(value: unknown): HistoryEntry | null {
  if (!isRecord(value)) return null;
  const { id, choreId, choreName, category, completedAt, completedOn, residents, editable } = value;
  if (typeof id !== "string" || typeof choreId !== "string" || typeof choreName !== "string") return null;
  if (typeof completedAt !== "string" || Number.isNaN(Date.parse(completedAt))) return null;
  if (typeof completedOn !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(completedOn)) return null;
  // A missing `residents` reads as nobody named.
  const named = residents === undefined || residents === null ? [] : Array.isArray(residents) ? parseAll(residents, parseHistoryResident) : null;
  if (named === null) return null;
  return { id, choreId, choreName, category: typeof category === "string" ? category : "", completedAt, completedOn, residents: named, editable: editable === true };
}

/** Strict: a page the app half understands would misplace entries, so anything off is an error with Retry. */
function parseHistoryPage(body: unknown): HistoryPage | null {
  if (!isRecord(body) || typeof body.date !== "string" || !Array.isArray(body.entries)) return null;
  if (body.next !== null && body.next !== undefined && typeof body.next !== "string") return null;
  const entries = parseAll(body.entries, parseHistoryEntry);
  return entries === null ? null : { date: body.date, entries, next: body.next ?? null };
}

/** Reads `GET /home/completions`: empty filters are left out of the query string. */
export async function getHistory(params: HistoryParams = {}): Promise<HistoryResult> {
  const query = new URLSearchParams();
  for (const key of ["resident", "category", "chore", "before"] as const) {
    const value = params[key];
    if (value) query.set(key, value);
  }
  const search = query.toString();
  try {
    const result = await authedRequest({ url: search === "" ? "/home/completions" : `/home/completions?${search}` });
    if (result.kind === "not-signed-in") return result;
    const { status, data } = result.response;
    if (status === 404) return { kind: "none" };
    if (status !== 200) return { kind: "error" };
    const page = parseHistoryPage(data);
    return page === null ? { kind: "error" } : { kind: "ok", ...page };
  } catch {
    return { kind: "offline" };
  }
}
