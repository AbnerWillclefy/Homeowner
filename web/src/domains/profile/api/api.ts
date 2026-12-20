import { parseMe, type Me } from "../../auth/api/meApi";
import type { AxiosRequestConfig } from "axios";
import { authedRequest, errorCode } from "../../auth/api/client";

/** The wire keys of the Baseline, in the API's order (0 = Sunday). The screen reorders them to start on Monday. */
export const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export const PREFERENCES = ["like", "neutral", "dislike"] as const;
export type Preference = (typeof PREFERENCES)[number];

/** The current or upcoming away period: Home-local dates, YYYY-MM-DD, the end inclusive. */
export interface Away {
  startsOn: string;
  endsOn: string;
}

/** Points per weekday; null means the day is unset. */
export type Baseline = Record<Weekday, number | null>;

export interface Profile {
  baseline: Baseline;
  /** Only the non-neutral Preferences; a Category that is absent is neutral. */
  preferences: Record<string, Preference>;
  /** Demand ids. */
  restrictions: string[];
  away: Away | null;
}

/** Ids come from the API, so a Category or Demand added there needs no change here. */
export type IdsResult =
  | { kind: "ok"; ids: string[] }
  | { kind: "not-signed-in" }
  /** The API could not be reached. */
  | { kind: "offline" }
  | { kind: "error" };

export type ProfileResult =
  | { kind: "ok"; profile: Profile }
  | { kind: "not-signed-in" }
  | { kind: "offline" }
  | { kind: "error" };

export type WriteResult = { kind: "ok" } | { kind: "not-signed-in" } | { kind: "offline" } | { kind: "error" };

function isPreference(value: unknown): value is Preference {
  return typeof value === "string" && (PREFERENCES as readonly string[]).includes(value);
}

function isStringList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

async function getIds(path: string, field: "categories" | "demands"): Promise<IdsResult> {
  try {
    const result = await authedRequest({ url: path });
    if (result.kind === "not-signed-in") return result;
    if (result.response.status !== 200) return { kind: "error" };
    const body: unknown = result.response.data;
    const ids = isRecord(body) ? body[field] : undefined;
    return isStringList(ids) ? { kind: "ok", ids } : { kind: "error" };
  } catch {
    return { kind: "offline" };
  }
}

export const getCategories = (): Promise<IdsResult> => getIds("/categories", "categories");
export const getDemands = (): Promise<IdsResult> => getIds("/demands", "demands");

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function parseAway(value: unknown): Away | null | undefined {
  if (value === null) return null;
  if (!isRecord(value)) return undefined;
  const { startsOn, endsOn } = value;
  return typeof startsOn === "string" && typeof endsOn === "string" && DATE.test(startsOn) && DATE.test(endsOn)
    ? { startsOn, endsOn }
    : undefined;
}

function parseProfile(body: unknown): Profile | null {
  if (typeof body !== "object" || body === null) return null;
  const { baseline, preferences, restrictions } = body as Record<string, unknown>;
  const away = parseAway((body as Record<string, unknown>).away);
  if (away === undefined) return null;
  if (typeof baseline !== "object" || baseline === null) return null;
  if (typeof preferences !== "object" || preferences === null) return null;
  if (!isStringList(restrictions)) return null;

  const days = {} as Baseline;
  for (const day of WEEKDAYS) {
    const points = (baseline as Record<string, unknown>)[day];
    if (points === undefined || points === null) days[day] = null;
    else if (typeof points === "number" && Number.isInteger(points)) days[day] = points;
    else return null;
  }

  const prefs: Record<string, Preference> = {};
  for (const [category, value] of Object.entries(preferences)) {
    if (!isPreference(value)) return null;
    prefs[category] = value;
  }
  return { baseline: days, preferences: prefs, restrictions, away };
}

export async function getProfile(): Promise<ProfileResult> {
  try {
    const result = await authedRequest({ url: "/me/profile" });
    if (result.kind === "not-signed-in") return result;
    if (result.response.status !== 200) return { kind: "error" };
    const profile = parseProfile(result.response.data);
    return profile ? { kind: "ok", profile } : { kind: "error" };
  } catch {
    return { kind: "offline" };
  }
}

export async function write(path: string, init: AxiosRequestConfig): Promise<WriteResult> {
  try {
    const result = await authedRequest({ ...init, url: path });
    if (result.kind === "not-signed-in") return result;
    return result.response.status === 204 ? { kind: "ok" } : { kind: "error" };
  } catch {
    return { kind: "offline" };
  }
}

/** Sets (a number) or clears (null) only the days named; the others are untouched. */
export function putBaseline(days: Partial<Record<Weekday, number | null>>): Promise<WriteResult> {
  return write("/me/baseline", { method: "PUT", data: days });
}

/** Neutral clears the Preference on the API. */
export function putPreference(category: string, preference: Preference): Promise<WriteResult> {
  return write(`/me/preferences/${encodeURIComponent(category)}`, {
    method: "PUT",
    data: { preference },
  });
}

/** Both directions are idempotent on the API. */
export function setRestriction(demand: string, restricted: boolean): Promise<WriteResult> {
  return write(`/me/restrictions/${encodeURIComponent(demand)}`, { method: restricted ? "PUT" : "DELETE" });
}

export type SetNameResult =
  /** `me` is the updated User, as the API now shows it. */
  | { kind: "ok"; me: Me }
  /** 400 `too_long`: over 40 characters. */
  | { kind: "too_long" }
  /** 400 `invalid`: for example a control character. */
  | { kind: "invalid" }
  | { kind: "not-signed-in" }
  | { kind: "offline" }
  | { kind: "error" };

/** Sets the display name, or clears it with null (the shown name is then the email's local part). */
export async function setName(name: string | null): Promise<SetNameResult> {
  try {
    const result = await authedRequest({
      url: "/me/name",
      method: "PUT",
      data: { name },
    });
    if (result.kind === "not-signed-in") return result;
    const { response } = result;
    if (response.status === 200) {
      const me = parseMe(response.data);
      return me === null ? { kind: "error" } : { kind: "ok", me };
    }
    if (response.status === 400) {
      const code = errorCode(response);
      if (code === "too_long" || code === "invalid") return { kind: code };
    }
    return { kind: "error" };
  } catch {
    return { kind: "offline" };
  }
}

export type SetAwayResult =
  | { kind: "ok" }
  /** 409 `away_end_before_start`. */
  | { kind: "away_end_before_start" }
  /** 409 `away_start_in_past`: a running period may keep its own start, a new one may not begin before today. */
  | { kind: "away_start_in_past" }
  | { kind: "not-signed-in" }
  | { kind: "offline" }
  | { kind: "error" };

/** Makes these Home-local dates the away period (the end is inclusive). */
export async function putAway(startsOn: string, endsOn: string): Promise<SetAwayResult> {
  try {
    const result = await authedRequest({ url: "/me/away", method: "PUT", data: { startsOn, endsOn } });
    if (result.kind === "not-signed-in") return result;
    const { response } = result;
    if (response.status === 204) return { kind: "ok" };
    if (response.status === 409) {
      const code = errorCode(response);
      if (code === "away_end_before_start" || code === "away_start_in_past") return { kind: code };
    }
    return { kind: "error" };
  } catch {
    return { kind: "offline" };
  }
}

/** Removes an upcoming period; a current one ends yesterday. Both leave no away period. */
export function deleteAway(): Promise<WriteResult> {
  return write("/me/away", { method: "DELETE" });
}
