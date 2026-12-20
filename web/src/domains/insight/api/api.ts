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

const DATE = /^\d{4}-\d{2}-\d{2}$/;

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
