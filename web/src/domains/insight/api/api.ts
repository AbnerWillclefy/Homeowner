import { authedRequest } from "../../auth/api/client";

/** One text in both languages, as the API stores it; the screen picks the device's. */
export interface InsightTexts {
  "en-US": string;
  "pt-BR": string;
}

/** One weekly insight, as `GET /home/insights` lists it. A week whose insight failed is not listed. */
export interface InsightEntry {
  /** The Monday of the week and its Sunday, YYYY-MM-DD in the Home's time zone. */
  weekStart: string;
  weekEnd: string;
  summary: InsightTexts;
  recommendation: InsightTexts;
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

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

function parseTexts(value: unknown): InsightTexts | null {
  if (!isRecord(value) || typeof value["en-US"] !== "string" || typeof value["pt-BR"] !== "string") return null;
  return { "en-US": value["en-US"], "pt-BR": value["pt-BR"] };
}

/** Strict: an entry the app half understands would show the wrong week or a blank text. */
function parseEntry(value: unknown): InsightEntry | null {
  if (!isRecord(value)) return null;
  const { weekStart, weekEnd, dismissed } = value;
  if (typeof weekStart !== "string" || !DAY.test(weekStart) || typeof weekEnd !== "string" || !DAY.test(weekEnd)) return null;
  if (typeof dismissed !== "boolean") return null;
  const summary = parseTexts(value.summary);
  const recommendation = parseTexts(value.recommendation);
  return summary && recommendation ? { weekStart, weekEnd, summary, recommendation, dismissed } : null;
}

function parsePage(body: unknown): InsightHistoryPage | null {
  if (!isRecord(body) || !Array.isArray(body.entries)) return null;
  if (body.next !== null && (typeof body.next !== "string" || !DAY.test(body.next))) return null;
  const entries: InsightEntry[] = [];
  for (const raw of body.entries) {
    const entry = parseEntry(raw);
    if (entry === null) return null;
    entries.push(entry);
  }
  return { entries, next: body.next };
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
