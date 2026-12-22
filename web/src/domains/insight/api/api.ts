import { authedRequest } from "../../auth/api/client";

/** A text in both languages, as the API stores it: the card shows the one for the device language. */
interface Localized {
  "en-US": string;
  "pt-BR": string;
}

/** The Resident's insight for one week (`GET /home/insights/current`). Model text: shown as plain text, never as HTML. */
export interface Insight {
  /** The Monday of the week and its Sunday, YYYY-MM-DD in the Home's zone. `weekStart` names the row to dismiss. */
  weekStart: string;
  weekEnd: string;
  summary: Localized;
  recommendation: Localized;
  dismissed: boolean;
  createdAt: string;
}

export type InsightResult =
  /** `insight` is null when there is none this week, or it was dismissed. */
  | { kind: "ok"; insight: Insight | null }
  /** 404: the User has no Home. */
  | { kind: "none" }
  | { kind: "not-signed-in" }
  | { kind: "offline" }
  | { kind: "error" };

export type DismissResult = { kind: "ok" } | { kind: "not-signed-in" } | { kind: "offline" } | { kind: "error" };

/** One weekly insight, as `GET /home/insights` lists it. A week whose insight failed is not listed. */
export interface InsightEntry {
  /** The Monday of the week and its Sunday, YYYY-MM-DD in the Home's time zone. */
  weekStart: string;
  weekEnd: string;
  summary: Localized;
  recommendation: Localized;
  /** A dismissed week stays in the history. */
  dismissed: boolean;
}

/** One page of the history, newest first. */
export interface InsightHistoryPage {
  entries: InsightEntry[];
  /** `weekStart` of the last entry, to send back as `before`; null on the last page. */
  next: string | null;
}

export type InsightHistoryResult =
  | ({ kind: "ok" } & InsightHistoryPage)
  | { kind: "not-signed-in" }
  | { kind: "offline" }
  | { kind: "error" };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

function parseLocalized(value: unknown): Localized | null {
  if (typeof value !== "object" || value === null) return null;
  const { "en-US": en, "pt-BR": pt } = value as Record<string, unknown>;
  return typeof en === "string" && en !== "" && typeof pt === "string" && pt !== "" ? { "en-US": en, "pt-BR": pt } : null;
}

function parseInsight(body: unknown): Insight | null {
  if (typeof body !== "object" || body === null) return null;
  const { weekStart, weekEnd, summary, recommendation, dismissed, createdAt } = body as Record<string, unknown>;
  if (typeof weekStart !== "string" || !DATE.test(weekStart) || typeof weekEnd !== "string" || !DATE.test(weekEnd)) return null;
  if (typeof dismissed !== "boolean" || typeof createdAt !== "string") return null;
  const parsedSummary = parseLocalized(summary);
  const parsedRecommendation = parseLocalized(recommendation);
  if (!parsedSummary || !parsedRecommendation) return null;
  return { weekStart, weekEnd, summary: parsedSummary, recommendation: parsedRecommendation, dismissed, createdAt };
}

/** Strict: an entry the app half understands would show the wrong week or a blank text. */
function parseEntry(value: unknown): InsightEntry | null {
  if (!isRecord(value)) return null;
  const { weekStart, weekEnd, dismissed } = value;
  if (typeof weekStart !== "string" || !DATE.test(weekStart) || typeof weekEnd !== "string" || !DATE.test(weekEnd)) return null;
  if (typeof dismissed !== "boolean") return null;
  const summary = parseLocalized(value.summary);
  const recommendation = parseLocalized(value.recommendation);
  return summary && recommendation ? { weekStart, weekEnd, summary, recommendation, dismissed } : null;
}

function parsePage(body: unknown): InsightHistoryPage | null {
  if (!isRecord(body) || !Array.isArray(body.entries)) return null;
  if (body.next !== null && (typeof body.next !== "string" || !DATE.test(body.next))) return null;
  const entries: InsightEntry[] = [];
  for (const raw of body.entries) {
    const entry = parseEntry(raw);
    if (entry === null) return null;
    entries.push(entry);
  }
  return { entries, next: body.next };
}

/** Reads `GET /home/insights/current`: an entry, or the JSON value null. Any other body is an error. */
export async function getCurrentInsight(): Promise<InsightResult> {
  try {
    const result = await authedRequest({ url: "/home/insights/current" });
    if (result.kind === "not-signed-in") return result;
    const { status, data } = result.response;
    if (status === 404) return { kind: "none" };
    if (status !== 200) return { kind: "error" };
    if (data === null) return { kind: "ok", insight: null };
    const insight = parseInsight(data);
    return insight ? { kind: "ok", insight } : { kind: "error" };
  } catch {
    return { kind: "offline" };
  }
}

/** Reads `GET /home/insights`: `before` is the `next` of the previous page; without it, the newest page. */
export async function getInsightHistory(before?: string): Promise<InsightHistoryResult> {
  try {
    const url = before ? `/home/insights?before=${encodeURIComponent(before)}` : "/home/insights";
    const result = await authedRequest({ url });
    if (result.kind === "not-signed-in") return result;
    const { status, data } = result.response;
    if (status !== 200) return { kind: "error" };
    const page = parsePage(data);
    return page === null ? { kind: "error" } : { kind: "ok", ...page };
  } catch {
    return { kind: "offline" };
  }
}

/** `POST /home/insights/{weekStart}/dismiss`: 204 is ok. There is no undo. */
export async function dismissInsight(weekStart: string): Promise<DismissResult> {
  try {
    const result = await authedRequest({ method: "POST", url: `/home/insights/${encodeURIComponent(weekStart)}/dismiss` });
    if (result.kind === "not-signed-in") return result;
    return result.response.status === 204 ? { kind: "ok" } : { kind: "error" };
  } catch {
    return { kind: "offline" };
  }
}
