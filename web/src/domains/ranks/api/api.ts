import { authedRequest } from "../../auth/api/client";

const MAX_ROWS = 50;

export const TIERS = ["bronze", "silver", "gold", "platinum", "diamond"] as const;
export type Tier = (typeof TIERS)[number];

/** The signed-in Resident's own Points and Tier, from `GET /me/rank`. Housemates never get Points. */
export interface Rank {
  points: number;
  tier: Tier;
  /** Null at the top tier. */
  nextTier: Tier | null;
  /** Points to `nextTier`; null at the top tier. */
  toNextTier: number | null;
  /** A Home-local day, YYYY-MM-DD, while the Tier is protected; else null. */
  protectedUntil: string | null;
  /** The highest tier whose rank-up moment the Resident has seen; Bronze when never set. */
  seenTier: Tier;
}

export type SeenResult = { kind: "ok" } | { kind: "not-signed-in" } | { kind: "offline" } | { kind: "error" };

export type RankResult = { kind: "ok"; rank: Rank } | { kind: "not-signed-in" } | { kind: "offline" } | { kind: "error" };

export const isTier = (value: unknown): value is Tier => TIERS.some((tier) => tier === value);
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;

function parseRank(body: unknown): Rank | null {
  if (typeof body !== "object" || body === null) return null;
  const { points, tier, nextTier, toNextTier, protectedUntil, seenTier } = body as Record<string, unknown>;
  if (!isCount(points) || !isTier(tier) || !isTier(seenTier)) return null;
  // The two fields go together: a next tier with no distance (or the reverse) cannot be drawn.
  if (nextTier == null || toNextTier == null) {
    if (nextTier != null || toNextTier != null) return null;
    return { points, tier, nextTier: null, toNextTier: null, protectedUntil: parseDay(protectedUntil), seenTier };
  }
  if (!isTier(nextTier) || !isCount(toNextTier)) return null;
  return { points, tier, nextTier, toNextTier, protectedUntil: parseDay(protectedUntil), seenTier };
}

const parseDay = (value: unknown): string | null => (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null);

/** Reads `GET /me/rank`. It needs no Home: the API answers 200 with the Points the User has. */
export async function getRank(): Promise<RankResult> {
  try {
    const result = await authedRequest({ url: "/me/rank" });
    if (result.kind === "not-signed-in") return result;
    if (result.response.status !== 200) return { kind: "error" };
    const rank = parseRank(result.response.data);
    return rank ? { kind: "ok", rank } : { kind: "error" };
  } catch {
    return { kind: "offline" };
  }
}

/**
 * One row of the global ranking. Exactly the four things the API shows about a stranger, plus `you`: the parser keeps
 * these keys and drops every other one, so a field added to the body can never reach a component.
 */
export interface RankingRow {
  /** Competition position: ties share it and the next one skips. */
  position: number;
  nickname: string;
  tier: Tier;
  points: number;
  you: boolean;
}

/** `GET /ranking`: the top 50, and the caller's own row wherever it stands (null when not opted in). */
export interface Ranking {
  rows: RankingRow[];
  me: RankingRow | null;
}

export type RankingResult = { kind: "ok"; ranking: Ranking } | { kind: "not-signed-in" } | { kind: "offline" } | { kind: "error" };

function parseRow(raw: unknown): RankingRow | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { position, nickname, tier, points, you } = raw as Record<string, unknown>;
  if (!isCount(position) || position < 1 || typeof nickname !== "string" || nickname === "" || !isTier(tier) || !isCount(points) || typeof you !== "boolean") return null;
  return { position, nickname, tier, points, you };
}

function parseRanking(body: unknown): Ranking | null {
  if (typeof body !== "object" || body === null) return null;
  const { rows, me } = body as Record<string, unknown>;
  if (!Array.isArray(rows) || rows.length > MAX_ROWS) return null;
  const parsed = rows.map(parseRow);
  if (parsed.some((row) => row === null)) return null;
  if (me === null) return { rows: parsed as RankingRow[], me: null };
  const own = parseRow(me);
  return own ? { rows: parsed as RankingRow[], me: own } : null;
}

/** Reads `GET /ranking`. One row that is not a row makes the whole read an error: a half list would misplace the Resident. */
export async function getRanking(): Promise<RankingResult> {
  try {
    const result = await authedRequest({ url: "/ranking" });
    if (result.kind === "not-signed-in") return result;
    if (result.response.status !== 200) return { kind: "error" };
    const ranking = parseRanking(result.response.data);
    return ranking ? { kind: "ok", ranking } : { kind: "error" };
  } catch {
    return { kind: "offline" };
  }
}

/** The answers of `PUT /me/nickname` the form shows by the field. */
type NicknameProblem = "nickname_too_short" | "nickname_too_long" | "nickname_invalid" | "nickname_taken";
const PROBLEMS: readonly string[] = ["nickname_too_short", "nickname_too_long", "nickname_invalid", "nickname_taken"];

export type PutNicknameResult =
  /** `nickname` is the trimmed one the API stored. */
  | { kind: "ok"; nickname: string }
  | { kind: NicknameProblem }
  | { kind: "not-signed-in" }
  | { kind: "offline" }
  | { kind: "error" };

/** Reads the API's code: `code` on the 409 (`nickname_taken`), `error` on the 400s. */
function nicknameCode(data: unknown): string | null {
  if (typeof data !== "object" || data === null) return null;
  const { code, error } = data as Record<string, unknown>;
  const found = typeof code === "string" ? code : error;
  return typeof found === "string" ? found : null;
}

/** Opts in or renames. The API trims, and the answer holds the nickname it stored. */
export async function putNickname(nickname: string): Promise<PutNicknameResult> {
  try {
    const result = await authedRequest({ url: "/me/nickname", method: "PUT", data: { nickname } });
    if (result.kind === "not-signed-in") return result;
    const { response } = result;
    if (response.status === 200) {
      const stored = (response.data as { nickname?: unknown } | null)?.nickname;
      return typeof stored === "string" && stored !== "" ? { kind: "ok", nickname: stored } : { kind: "error" };
    }
    const code = nicknameCode(response.data);
    if ((response.status === 400 || response.status === 409) && code !== null && PROBLEMS.includes(code)) return { kind: code as NicknameProblem };
    return { kind: "error" };
  } catch {
    return { kind: "offline" };
  }
}

export type DeleteNicknameResult = { kind: "ok" } | { kind: "not-signed-in" } | { kind: "offline" } | { kind: "error" };

/** Opts out: the Resident leaves the ranking on the next read and the nickname is free. Doing it twice is fine. */
export async function deleteNickname(): Promise<DeleteNicknameResult> {
  try {
    const result = await authedRequest({ url: "/me/nickname", method: "DELETE" });
    if (result.kind === "not-signed-in") return result;
    return result.response.status === 204 ? { kind: "ok" } : { kind: "error" };
  } catch {
    return { kind: "offline" };
  }
}

/** `POST /me/rank/seen`: the Resident saw the rank-up to `tier`. 204 is ok; the server keeps the higher of the two tiers. */
export async function postRankSeen(tier: Tier): Promise<SeenResult> {
  try {
    const result = await authedRequest({ method: "POST", url: "/me/rank/seen", data: { tier } });
    if (result.kind === "not-signed-in") return result;
    return result.response.status === 204 ? { kind: "ok" } : { kind: "error" };
  } catch {
    return { kind: "offline" };
  }
}
