import type { ChoreWire } from "../../chores/api/api";
import type { AxiosRequestConfig } from "axios";
import { authedRequest } from "../../auth/api/client";
import { parseFields, type FieldCodes } from "../../../shared/api/fieldErrors";

/** What a Resident can change about their Home. `allocationTime` is "HH:MM", 24 hours, in the Home's zone. */
export interface HomeSettings {
  /** The Home's name. Optional to send, but a PUT that omits it clears it. */
  name?: string;
  timezone: string;
  allocationTime: string;
}

export interface Home extends HomeSettings {
  id: string;
  /** "" when the Home has no name. */
  name: string;
}

export type { FieldCodes };

/** Failures every call can have. */
export type Failure =
  | { kind: "not-signed-in" }
  /** The API could not be reached. Whatever was typed is still good. */
  | { kind: "offline" }
  | { kind: "error" };

export type FailureReason = Failure["kind"];

export type GetHomeResult = { kind: "ok"; home: Home } | { kind: "none" } | Failure;

export type CreateHomeResult =
  | { kind: "ok"; home: Home }
  /** 409: the caller already lives in a Home; load it instead. */
  | { kind: "already-resident" }
  | { kind: "invalid"; fields: FieldCodes }
  | Failure;

export type UpdateHomeResult =
  | { kind: "ok"; home: Home }
  | { kind: "none" }
  /** 409: the caller now lives in another Home than the one the screen showed; nothing changed. */
  | { kind: "moved" }
  | { kind: "invalid"; fields: FieldCodes }
  | Failure;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function parseHome(body: unknown): Home | null {
  if (!isRecord(body)) return null;
  const { id, timezone, allocationTime } = body;
  if (typeof id !== "string" || typeof timezone !== "string" || typeof allocationTime !== "string") return null;
  return { id, name: typeof body["name"] === "string" ? body["name"] : "", timezone, allocationTime };
}

type Shared = { kind: "ok"; home: Home } | { kind: "invalid"; fields: FieldCodes } | Failure;

/**
 * The flow every Home call shares: send, pass a missing session through, read a 400 as field codes, and
 * read `okStatus` as a Home. `special` maps the statuses that are particular to the call; it is checked first,
 * so a call whose success has no body can map its status there.
 */
async function sendHome<S>(
  request: AxiosRequestConfig,
  okStatus: number,
  special: Readonly<Record<number, S>>,
  url = "/home",
): Promise<Shared | S> {
  try {
    const result = await authedRequest({ ...request, url });
    if (result.kind === "not-signed-in") return result;
    const { response } = result;
    const mapped = special[response.status];
    if (mapped !== undefined) return mapped;
    if (response.status === 400) {
      const fields = parseFields(response);
      return fields ? { kind: "invalid", fields } : { kind: "error" };
    }
    if (response.status !== okStatus) return { kind: "error" };
    const home = parseHome(response.data);
    return home ? { kind: "ok", home } : { kind: "error" };
  } catch {
    return { kind: "offline" };
  }
}

function withBody(method: string, body: HomeSettings | (HomeSettings & { chores: ChoreWire[] })): AxiosRequestConfig {
  return { method, data: body };
}

/** The caller's Home. `none` (a 404) means they have not made one yet. */
export async function getHome(): Promise<GetHomeResult> {
  const result = await sendHome<{ kind: "none" }>({}, 200, { 404: { kind: "none" } });
  // A GET sends nothing, so there is nothing for a 400 to be about.
  return result.kind === "invalid" ? { kind: "error" } : result;
}

/**
 * Creates the Home. `chores` are the reviewed Chores to create with it in the same transaction; the API's
 * field errors for them are keyed `chores.<index>.<field>`.
 */
export function createHome(settings: HomeSettings, chores: readonly ChoreWire[] = []): Promise<CreateHomeResult> {
  const body = chores.length > 0 ? { ...settings, chores: [...chores] } : settings;
  return sendHome<{ kind: "already-resident" }>(withBody("POST", body), 201, { 409: { kind: "already-resident" } });
}

/** `none` (404) means the caller has no Home, so there is nothing left to leave; `moved` (409), that they live in another. */
export type LeaveHomeResult = { kind: "ok" } | { kind: "none" } | { kind: "moved" } | Failure;

/**
 * The caller leaves their Home. The API removes their Home-specific settings and keeps their profile, and
 * deletes the Home when they were its last Resident. It always means the caller; `homeId` is the Home the screen
 * shows, so the API refuses when that is no longer theirs.
 */
export async function leaveHome(homeId: string): Promise<LeaveHomeResult> {
  // The 204 has no body, so it is mapped as a special status rather than read as a Home.
  const result = await sendHome<{ kind: "ok" } | { kind: "none" } | { kind: "moved" }>(
    { method: "DELETE", params: { homeId } },
    204,
    { 204: { kind: "ok" }, 404: { kind: "none" }, 409: { kind: "moved" } },
    "/home/residents/me",
  );
  // A DELETE sends nothing, so there is nothing for a 400 to be about, and it never returns a Home.
  return result.kind === "invalid" || (result.kind === "ok" && "home" in result) ? { kind: "error" } : result;
}

/** Replaces the Home's settings. Any Resident can. `homeId` is the Home the screen shows (see `leaveHome`). */
export function updateHome(homeId: string, settings: HomeSettings): Promise<UpdateHomeResult> {
  return sendHome<{ kind: "none" } | { kind: "moved" }>({ ...withBody("PUT", settings), params: { homeId } }, 200, {
    404: { kind: "none" },
    409: { kind: "moved" },
  });
}
