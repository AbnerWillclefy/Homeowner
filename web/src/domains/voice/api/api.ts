import type { Locale } from "../../../shared/i18n/locales";
import { authedRequest } from "../../auth/api/client";
import type { ChoreWire } from "../../chores/api/api";

/** One proposal, as far as the app trusts it: a closed kind, ids and Chore data. Model text never gets this far. */
export type PlainAction =
  | { kind: "create_chore"; choreName: string; body: ChoreWire }
  | { kind: "edit_chore"; choreId: string; choreName: string; changed: ChangedField[]; body: ChoreWire; lastDone?: string }
  /** `openedOn` is the day the Task opened, sent so two Tasks of the same Chore can be told apart in a pick. */
  | { kind: TaskKind; taskId: string; choreName: string; openedOn?: string }
  /**
   * A Completion to record: `on` is the Home-local day. Each slot of `people` is one person: one id is resolved, several
   * or none are a pick the Resident makes. `heldBy` are the other Residents holding the Chore's open Task today.
   * `lastDone` is the Chore's latest Completion, sent on a pick's candidates.
   */
  | { kind: "record"; choreId: string; choreName: string; on: string; people: string[][]; heldBy: string[]; alreadyRecorded: boolean; lastDone?: string };

export type VoiceAction =
  | PlainAction
  /** Several matches: the Resident picks one, which replaces this; until then it is never sent. */
  | { kind: "choice"; candidates: PlainAction[] };

const TASK_KINDS = ["take", "refuse"] as const;
type TaskKind = (typeof TASK_KINDS)[number];

const CHANGED_FIELDS = ["name", "category", "baseEffort", "importance", "intervalDays", "allowedWeekdays"] as const;
export type ChangedField = (typeof CHANGED_FIELDS)[number];

interface Interpretation {
  /** `partial`: part of the sentence is no action; the actions that did come out are shown and Confirm is required. */
  status: "ok" | "partial" | "nothing_understood" | "too_many";
  actions: VoiceAction[];
  remaining: number;
  /** Spans of what the Resident said that asked for nothing; shown as quotes, never an action. Empty unless `partial`. */
  notUnderstood: string[];
}

export type InterpretResult =
  | { kind: "ok"; interpretation: Interpretation }
  /** 429: the daily limit. */
  | { kind: "limit" }
  /** 503: voice is off in this environment. */
  | { kind: "unavailable" }
  /** 502 or 504: the model failed or timed out. */
  | { kind: "failed" }
  /** 400: the server refused the transcript. */
  | { kind: "invalid" }
  | { kind: "offline" }
  | { kind: "not-signed-in" }
  | { kind: "error" };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const isList = (v: unknown, type: string): boolean => Array.isArray(v) && v.every((x) => typeof x === type);
const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T => list.some((x) => x === v);

function parseBody(v: unknown): ChoreWire | null {
  if (!isRecord(v)) return null;
  const ok =
    typeof v.name === "string" &&
    typeof v.category === "string" &&
    isList(v.demands, "string") &&
    typeof v.baseEffort === "number" &&
    typeof v.importance === "string" &&
    typeof v.people === "number" &&
    (v.intervalDays === null || typeof v.intervalDays === "number") &&
    isList(v.allowedWeekdays, "number") &&
    typeof v.buildsUp === "boolean";
  return ok ? (v as unknown as ChoreWire) : null;
}

function parseAction(raw: unknown, allowChoice: boolean): VoiceAction | null {
  if (!isRecord(raw)) return null;
  const { kind, choreName } = raw;
  if (Array.isArray(raw.candidates) && raw.candidates.length > 0) {
    const nested = raw.candidates.map((c) => parseAction(c, false));
    return allowChoice && nested.every((c) => c !== null) ? { kind: "choice", candidates: nested as PlainAction[] } : null;
  }
  if (typeof choreName !== "string") return null;
  const body = isRecord(raw.request) ? parseBody(raw.request.body) : null;
  // Optional, so a PWA that deploys before the API still parses; when present they must be strings.
  const { openedOn, lastDone } = raw;
  if ((openedOn !== undefined && typeof openedOn !== "string") || (lastDone !== undefined && typeof lastDone !== "string")) return null;
  const extra = (day: string | undefined, key: "openedOn" | "lastDone") => (day === undefined ? {} : { [key]: day });
  if (kind === "create_chore") return body ? { kind, choreName, body } : null;
  if (kind === "edit_chore") {
    const { choreId, changed } = raw;
    if (!body || typeof choreId !== "string" || !Array.isArray(changed) || !changed.every((f) => oneOf(CHANGED_FIELDS, f))) return null;
    return { kind, choreId, choreName, changed: changed as ChangedField[], body, ...extra(lastDone, "lastDone") };
  }
  if (kind === "record") {
    const { choreId, on, people } = raw;
    const heldBy = raw.heldBy ?? [];
    const recorded = raw.alreadyRecorded ?? false;
    const slots = Array.isArray(people) && people.every((slot) => isList(slot, "string"));
    if (typeof choreId !== "string" || typeof on !== "string" || !slots || !isList(heldBy, "string") || typeof recorded !== "boolean") return null;
    return { kind, choreId, choreName, on, people: people as string[][], heldBy: heldBy as string[], alreadyRecorded: recorded, ...extra(lastDone, "lastDone") };
  }
  if (oneOf(TASK_KINDS, kind) && typeof raw.taskId === "string") return { kind, taskId: raw.taskId, choreName, ...extra(openedOn, "openedOn") };
  return null;
}

/** Strict: anything outside the closed set makes the whole answer an error, so nothing odd is ever applied (but see "accept"). */
/** @internal used only by tests or e2e/ */
export function parseInterpretation(body: unknown): Interpretation | null {
  if (!isRecord(body) || !Array.isArray(body.actions) || typeof body.remaining !== "number") return null;
  const status = body.status;
  if (status !== "ok" && status !== "partial" && status !== "nothing_understood" && status !== "too_many") return null;
  // An older server may still propose "accept", which the app no longer has: that one action is dropped, not the whole answer.
  const actions = body.actions.filter((a) => !(isRecord(a) && a.kind === "accept")).map((a) => parseAction(a, true));
  if (actions.some((a) => a === null)) return null;
  const quotes = body.notUnderstood ?? [];
  if (!isList(quotes, "string")) return null;
  return { status, actions: actions as VoiceAction[], remaining: body.remaining, notUnderstood: quotes as string[] };
}

const FAILURES: Record<number, InterpretResult> = {
  400: { kind: "invalid" },
  429: { kind: "limit" },
  503: { kind: "unavailable" },
  502: { kind: "failed" },
  504: { kind: "failed" },
};

/** An earlier turn of the conversation: the words, and the actions as they stand after the Resident's removals and picks. */
export interface Turn {
  transcript: string;
  actions: VoiceAction[];
}

/** An action as the API sent it, the shape its history reads. A Chore keeps only its body: the route and method are the server's own. */
function toWire(action: VoiceAction): unknown {
  switch (action.kind) {
    case "choice":
      return { candidates: action.candidates.map(toWire) };
    case "create_chore":
      return { kind: action.kind, choreName: action.choreName, request: { body: action.body } };
    case "edit_chore":
      return { kind: action.kind, choreId: action.choreId, choreName: action.choreName, changed: action.changed, request: { body: action.body } };
    default:
      return action;
  }
}

/** Sends the transcript, as text, and the earlier turns since the last apply, to be turned into proposals. Nothing is changed by this call. */
export async function interpret(transcript: string, locale: Locale, history: Turn[]): Promise<InterpretResult> {
  const turns = history.map((turn) => ({ transcript: turn.transcript, actions: turn.actions.map(toWire) }));
  try {
    const result = await authedRequest({ url: "/home/voice/interpret", method: "POST", data: { transcript, locale, history: turns } });
    if (result.kind === "not-signed-in") return result;
    const { status, data } = result.response;
    if (status === 200) {
      const interpretation = parseInterpretation(data);
      // Defence in depth: the server checks it too, but a quote that is not the Resident's own words is never shown.
      if (!interpretation) return { kind: "error" };
      return { kind: "ok", interpretation: { ...interpretation, notUnderstood: interpretation.notUnderstood.filter((words) => transcript.includes(words)) } };
    }
    return FAILURES[status] ?? { kind: "error" };
  } catch {
    return { kind: "offline" };
  }
}

export type VoiceAllowanceResult =
  | { kind: "ok"; remaining: number; limit: number }
  /** 503: voice is off in this environment. */
  | { kind: "unavailable" }
  | { kind: "offline" }
  | { kind: "not-signed-in" }
  | { kind: "error" };

/** Reads `GET /home/voice`: the commands left today. Strict on both numbers, so a count is never shown from a doubtful body. */
export async function getVoiceAllowance(): Promise<VoiceAllowanceResult> {
  try {
    const result = await authedRequest({ url: "/home/voice" });
    if (result.kind === "not-signed-in") return result;
    const { status, data } = result.response;
    if (status === 503) return { kind: "unavailable" };
    if (status !== 200 || !isRecord(data)) return { kind: "error" };
    const { remaining, limit } = data;
    if (!Number.isInteger(remaining) || !Number.isInteger(limit)) return { kind: "error" };
    const [left, max] = [remaining as number, limit as number];
    return left >= 0 && left <= max ? { kind: "ok", remaining: left, limit: max } : { kind: "error" };
  } catch {
    return { kind: "offline" };
  }
}
