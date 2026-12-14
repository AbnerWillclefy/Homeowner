import type { Locale } from "../../../shared/i18n/locales";
import type { AxiosRequestConfig } from "axios";
import { authedRequest, errorCode } from "../../auth/api/client";

/** An open Task as the Day Plan shows it. Dates are "YYYY-MM-DD". */
export interface PlanTask {
  id: string;
  choreId: string;
  choreName: string;
  windowStart: string;
  windowEnd: string;
  currentEffort: number;
  baseEffort: number;
  people: number;
  /** An Importance id: essential, normal or nice_to_have. */
  importance: string;
  /** A stable reason id, localised by the app. Empty before the day is planned. */
  reason?: string;
  /**
   * The Chore's Category id. Absent from an older API and possibly an id the app has no style for, so it is
   * optional and a card without a known one renders neutral.
   */
  category?: string;
  /** The Resident it is assigned to accepted it today. Absent from an older API. */
  committed?: boolean;
  /**
   * The Chore has reached its Effort cap, so a two-person Task would be kinder. Absent from an older API,
   * which reads as false.
   */
  suggestTwoPerson?: boolean;
  /** The other Residents' ids the Task is also given to (a two-person Task). Absent means none. */
  with?: string[];
  /**
   * The Resident the Chore is reserved for, when the Task is waiting in the pool for them. Null or absent: nobody
   * (an older API omits it). Read leniently, like `with`.
   */
  responsibleResidentId?: string | null;
  /**
   * When the Chore was last done: the Home-local day and the Residents on that Completion (empty when they have
   * left). Absent when never done, or from an older API; read leniently, like `with`.
   */
  lastDone?: { date: string; residentIds: string[] };
}

/** A Task the signed-in Resident completed today. */
export interface CompletedTask {
  id: string;
  choreName: string;
  /** An instant, RFC 3339. */
  completedAt: string;
  /** The Chore's Category id. Optional and read leniently, as on `PlanTask`. */
  category?: string;
  /**
   * The other Residents' ids on the Completion: empty for a one-person Task. An older API omits it, which
   * reads as empty.
   */
  with: string[];
}

/** A Task another Resident completed today. It carries no Completion id: only its owner can move it. */
export interface OtherDone {
  id: string;
  choreName: string;
  /** An instant, RFC 3339. */
  completedAt: string;
  /** The Chore's Category id. Optional and read leniently, as on `PlanTask`. */
  category?: string;
  /** The other Residents' ids on the Completion: empty for a one-person Task. */
  with: string[];
}

export interface ResidentTasks {
  residentId: string;
  tasks: PlanTask[];
  /** What this Resident completed today, oldest first. Always an array: an absent or odd `done` reads as empty. */
  done: OtherDone[];
}

/** The Home's Day Plan for today, seen by the signed-in Resident. */
export interface DayPlan {
  date: string;
  /** "HH:MM" in the Home's zone: when the plan comes. */
  allocationTime: string;
  planned: boolean;
  /** Today's run exists but the checker refused the proposal, so nothing is assigned. */
  rejected: boolean;
  allocator: string;
  /** The caller's Energy for the plan: null before it, 0 when they have no Baseline for the weekday. */
  energy: number | null;
  mine: PlanTask[];
  others: ResidentTasks[];
  pool: PlanTask[];
  /** The caller's Tasks completed today, oldest first. The other Residents' are in `others[].done`. */
  doneToday: CompletedTask[];
  /** Absent when there is none: before the plan, after a rejected run, or from an older API. */
  explanation?: Explanation;
}

/**
 * Why the Resident's day looks the way it does, in plain words. Server data in both languages at once: the
 * app picks one by Locale and never translates it. `source` says who wrote it: the model ("llm") or a
 * template filled from the recorded reasons ("template").
 */
export interface Explanation {
  source: "llm" | "template";
  headline: Record<Locale, string>;
  detail: Record<Locale, string>;
}

export type Failure = { kind: "not-signed-in" } | { kind: "offline" } | { kind: "error" };

export type DayPlanResult =
  | { kind: "ok"; plan: DayPlan }
  /** 404: the User has no Home, or the Task is unknown. */
  | { kind: "none" }
  | Failure;

/** What an action answers: a Day Plan result, or 409 when the screen was stale. */
export type ActionResult =
  | DayPlanResult
  /** 409: `code` is the API's `error` ("unknown" when unreadable). Only actions return it. */
  | { kind: "conflict"; code: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseTask(body: unknown): PlanTask | null {
  if (!isRecord(body)) return null;
  const { id, choreId, choreName, windowStart, windowEnd, currentEffort, baseEffort, people, importance, reason } = body;
  if (
    typeof id !== "string" ||
    typeof choreId !== "string" ||
    typeof choreName !== "string" ||
    typeof windowStart !== "string" ||
    typeof windowEnd !== "string" ||
    typeof currentEffort !== "number" ||
    typeof baseEffort !== "number" ||
    typeof people !== "number" ||
    typeof importance !== "string" ||
    !(reason === undefined || typeof reason === "string") ||
    !(body.committed === undefined || typeof body.committed === "boolean")
  ) {
    return null;
  }
  const task: PlanTask = { id, choreId, choreName, windowStart, windowEnd, currentEffort, baseEffort, people, importance };
  // Lenient on purpose: a missing or odd category must never turn the whole plan into an error.
  if (typeof body.category === "string") task.category = body.category;
  if (typeof body.committed === "boolean") task.committed = body.committed;
  if (body.suggestTwoPerson === true) task.suggestTwoPerson = true;
  if (Array.isArray(body.with)) {
    const partners = body.with.filter((id): id is string => typeof id === "string");
    if (partners.length > 0) task.with = partners;
  }
  if (typeof body.responsibleResidentId === "string") task.responsibleResidentId = body.responsibleResidentId;
  const last = body.lastDone;
  if (isRecord(last) && typeof last.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(last.date) && Array.isArray(last.residentIds) && last.residentIds.every((r) => typeof r === "string")) {
    task.lastDone = { date: last.date, residentIds: last.residentIds as string[] };
  }
  return reason === undefined ? task : { ...task, reason };
}

function parseCompleted(body: unknown): CompletedTask | null {
  if (!isRecord(body)) return null;
  const { id, choreName, completedAt } = body;
  if (typeof id !== "string" || typeof choreName !== "string" || typeof completedAt !== "string") return null;
  // Lenient on purpose: a missing or odd `with` or category must never turn the whole plan into an error.
  const partners = Array.isArray(body.with) && body.with.every((p) => typeof p === "string") ? (body.with as string[]) : [];
  const done: CompletedTask = { id, choreName, completedAt, with: partners };
  if (typeof body.category === "string") done.category = body.category;
  return done;
}

/** Lenient like `parseCompleted`: an entry that cannot be read is dropped, never an error for the plan. */
function parseOtherDone(value: unknown): OtherDone[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item): OtherDone[] => {
    const done = parseCompleted(item);
    return done ? [{ id: done.id, choreName: done.choreName, completedAt: done.completedAt, ...(done.category !== undefined && { category: done.category }), with: done.with }] : [];
  });
}

function parseDone(value: unknown): CompletedTask[] | null {
  if (value === null || value === undefined) return [];
  if (!Array.isArray(value)) return null;
  const done = value.map(parseCompleted);
  return done.every((d) => d !== null) ? done : null;
}

/** A list of Tasks, where null (a Go nil slice) means none. Null result: something in it is unreadable. */
function parseTasks(value: unknown): PlanTask[] | null {
  if (value === null || value === undefined) return [];
  if (!Array.isArray(value)) return null;
  const tasks = value.map(parseTask);
  return tasks.every((t) => t !== null) ? tasks : null;
}

function parseOthers(value: unknown): ResidentTasks[] | null {
  if (value === null || value === undefined) return [];
  if (!Array.isArray(value)) return null;
  const others: ResidentTasks[] = [];
  for (const item of value) {
    if (!isRecord(item) || typeof item.residentId !== "string") return null;
    const tasks = parseTasks(item.tasks);
    if (!tasks) return null;
    others.push({ residentId: item.residentId, tasks, done: parseOtherDone(item.done) });
  }
  return others;
}

/** A non-blank string in both languages, or null. */
function parseBilingual(value: unknown): Record<Locale, string> | null {
  if (!isRecord(value)) return null;
  const en = value["en-US"];
  const pt = value["pt-BR"];
  if (typeof en !== "string" || typeof pt !== "string" || en.trim() === "" || pt.trim() === "") return null;
  return { "en-US": en, "pt-BR": pt };
}

/**
 * Lenient: anything that is not a full explanation (a known source, a headline and a detail in both languages,
 * none blank) is none, never a failed plan. An older server that sends only `text` therefore shows no card.
 */
function parseExplanation(value: unknown): Explanation | null {
  if (!isRecord(value)) return null;
  const { source } = value;
  const headline = parseBilingual(value.headline);
  const detail = parseBilingual(value.detail);
  if ((source !== "llm" && source !== "template") || !headline || !detail) return null;
  return { source, headline, detail };
}

function parseDayPlan(body: unknown): DayPlan | null {
  if (!isRecord(body)) return null;
  const { date, allocationTime, planned, rejected, allocator, energy } = body;
  const mine = parseTasks(body.mine);
  const others = parseOthers(body.others);
  const pool = parseTasks(body.pool);
  const doneToday = parseDone(body.doneToday);
  if (
    typeof date !== "string" ||
    typeof allocationTime !== "string" ||
    typeof planned !== "boolean" ||
    typeof rejected !== "boolean" ||
    typeof allocator !== "string" ||
    !(energy === null || typeof energy === "number") ||
    !mine ||
    !others ||
    !pool ||
    !doneToday
  ) {
    return null;
  }
  const plan: DayPlan = {
    date,
    allocationTime,
    planned,
    rejected,
    allocator,
    energy,
    mine,
    others,
    pool,
    doneToday,
  };
  const explanation = parseExplanation(body.explanation);
  return explanation ? { ...plan, explanation } : plan;
}

/** Today's Day Plan for the signed-in Resident's Home. Before the Allocation time it is an unplanned plan, not a failure. */
export function getDayPlan(): Promise<DayPlanResult> {
  return dayPlanCall("/home/day-plan");
}

/**
 * Plans the signed-in Resident alone, right now, from what is still in today's pool ("Get my tasks right
 * away"). It takes no Resident id and no body, and answers with the same Day Plan as getDayPlan. Safe to repeat.
 */
export function planMyDay(): Promise<DayPlanResult> {
  return dayPlanCall("/home/day-plan/me", { method: "POST" });
}

/** Lets a request outlive the page, for a write sent as the page is hidden (ADR 0029). */
export interface KeepAlive {
  keepalive?: boolean;
}

const post = (path: string, { keepalive }: KeepAlive = {}) =>
  send(path, { method: "POST", ...(keepalive && { fetchOptions: { keepalive } }) });
const taskPath = (id: string, action: string) => `/home/tasks/${encodeURIComponent(id)}/${action}`;

/** Accepts one of the caller's Proposed Tasks: it becomes Committed. */
export const acceptTask = (id: string) => post(taskPath(id, "accept"));
/** Accepts every Proposed Task of the caller at once. */
export const acceptAll = () => post("/home/day-plan/accept-all");
/** Refuses one of the caller's Proposed Tasks: it goes back to the pool. */
export const refuseTask = (id: string, options?: KeepAlive) => post(taskPath(id, "refuse"), options);
/** Takes a Task from the pool. */
export const takeTask = (id: string) => post(taskPath(id, "take"));
/** Records the Completion of one of the caller's Tasks. */
export const completeTask = (id: string, options?: KeepAlive) => post(taskPath(id, "complete"), options);

/** The 400 codes `POST /home/chores/{id}/completions` refuses with (backend/internal/dayplan/handler_actions.go). */
const RECORD_INVALID = ["invalid_on", "in_future", "too_old", "wrong_resident_count", "not_a_resident"] as const;
/** Its 409 codes: the Chore is already recorded that day, a later Completion exists, or a one-off Chore is done. */
const RECORD_CONFLICTS = ["already_recorded", "before_last_completion", "already_done"] as const;

export type RecordResult =
  | { kind: "ok"; completionId: string }
  | { kind: "conflict"; code: (typeof RECORD_CONFLICTS)[number] }
  | { kind: "invalid"; code: (typeof RECORD_INVALID)[number] }
  /** 404: the Chore is not in the Home. */
  | { kind: "none" }
  | Failure;

const known = <T extends readonly string[]>(codes: T, code: string | null): code is T[number] => codes.some((c) => c === code);

/**
 * Records a Completion of a Chore on `on` ("YYYY-MM-DD", the Home's day) by the named Residents, whoever holds
 * its Task. It sends at once and has nothing to undo: it is corrected from the Home history. A code the app does
 * not know, or a 201 without its id, is an error.
 */
export async function recordCompletion(choreId: string, body: { on: string; residentIds: string[] }): Promise<RecordResult> {
  try {
    const result = await authedRequest({ url: `/home/chores/${encodeURIComponent(choreId)}/completions`, method: "POST", data: body });
    if (result.kind === "not-signed-in") return result;
    const { response } = result;
    const code = errorCode(response);
    if (response.status === 404) return { kind: "none" };
    if (response.status === 400) return known(RECORD_INVALID, code) ? { kind: "invalid", code } : { kind: "error" };
    if (response.status === 409) return known(RECORD_CONFLICTS, code) ? { kind: "conflict", code } : { kind: "error" };
    if (response.status !== 201) return { kind: "error" };
    const id = isRecord(response.data) ? response.data.completionId : undefined;
    return typeof id === "string" && id !== "" ? { kind: "ok", completionId: id } : { kind: "error" };
  } catch {
    return { kind: "offline" };
  }
}

/** A read: a 409 is not something a read can get, so it counts as an error. */
async function dayPlanCall(path: string, init?: AxiosRequestConfig): Promise<DayPlanResult> {
  const result = await send(path, init);
  return result.kind === "conflict" ? { kind: "error" } : result;
}

async function send(path: string, init?: AxiosRequestConfig): Promise<ActionResult> {
  try {
    const result = await authedRequest({ ...init, url: path });
    if (result.kind === "not-signed-in") return result;
    if (result.response.status === 404) return { kind: "none" };
    if (result.response.status === 409) return { kind: "conflict", code: errorCode(result.response) ?? "unknown" };
    if (result.response.status !== 200) return { kind: "error" };
    const plan = parseDayPlan(result.response.data);
    return plan ? { kind: "ok", plan } : { kind: "error" };
  } catch {
    return { kind: "offline" };
  }
}
