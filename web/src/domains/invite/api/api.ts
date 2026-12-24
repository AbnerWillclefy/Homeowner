import type { AxiosResponse } from "axios";
import { httpClient } from "../../../shared/api/http";
import { parseHome, type Failure, type Home } from "../../home/api/api";
import { authedRequest, errorCode } from "../../auth/api/client";

/** Why an Invite cannot be used. The person needs a new link for any of them. */
export type DeadInvite = "not-found" | "used" | "expired";

export type CreateInviteResult =
  | { kind: "ok"; token: string; expiresAt: string }
  /** 404: the caller has no Home to invite anyone into. */
  | { kind: "none" }
  | Failure;

/**
 * `expiresAt` is the RFC 3339 instant the link stops working: all a signed-out caller may learn of an Invite.
 * `livesHere` is only told to a signed-in Resident of the Invite's Home.
 */
export type LookupInviteResult = { kind: "valid"; expiresAt: string; livesHere?: true } | { kind: DeadInvite } | { kind: "offline" } | { kind: "error" };

export type AcceptInviteResult =
  | { kind: "ok"; home: Home }
  /** 409: joining means leaving the caller's current Home. Resend with confirmLeave. */
  | { kind: "would-leave" }
  /** 409: the caller already lives in the Home this Invite is for. */
  | { kind: "already-here" }
  | { kind: DeadInvite }
  | Failure;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** 404 and 410 mean the same for lookup and accept; null when the response is neither. */
function deadInvite(response: AxiosResponse): DeadInvite | null {
  if (response.status === 404) return "not-found";
  if (response.status !== 410) return null;
  const code = errorCode(response);
  return code === "used" || code === "expired" ? code : null;
}

/**
 * A new single-use Invite to the caller's Home. The token is shown once; build the link from it. `replaces` is the
 * token of the link this one takes over: the server stops that one working. No body when there is nothing to replace.
 */
export async function createInvite(replaces?: string): Promise<CreateInviteResult> {
  try {
    const result = await authedRequest({ url: "/home/invites", method: "POST", ...(replaces === undefined ? {} : { data: { replaces } }) });
    if (result.kind === "not-signed-in") return result;
    const { response } = result;
    if (response.status === 404) return { kind: "none" };
    if (response.status !== 201) return { kind: "error" };
    const body: unknown = response.data;
    if (!isRecord(body) || typeof body.token !== "string" || typeof body.expiresAt !== "string") {
      return { kind: "error" };
    }
    return { kind: "ok", token: body.token, expiresAt: body.expiresAt };
  } catch {
    return { kind: "offline" };
  }
}

const lookupPath = (token: string) => `/invites/${encodeURIComponent(token)}`;

function parseLookup(response: AxiosResponse): LookupInviteResult {
  const dead = deadInvite(response);
  if (dead) return { kind: dead };
  if (response.status !== 200) return { kind: "error" };
  const body: unknown = response.data;
  if (!isRecord(body) || body.valid !== true || typeof body.expiresAt !== "string" || Number.isNaN(Date.parse(body.expiresAt))) {
    return { kind: "error" };
  }
  return { kind: "valid", expiresAt: body.expiresAt, ...(body.livesHere === true && { livesHere: true }) };
}

/** Whether an Invite can still be used, and until when. Needs no session, and never uses the Invite up. */
export async function lookupInvite(token: string): Promise<LookupInviteResult> {
  try {
    return parseLookup(await httpClient.get(lookupPath(token)));
  } catch {
    return { kind: "offline" };
  }
}

/** `lookupInvite` with the session, so the API also says whether the caller already lives in the Invite's Home. */
export async function lookupInviteSignedIn(token: string): Promise<LookupInviteResult> {
  try {
    const result = await authedRequest({ url: lookupPath(token) });
    // The Home read beside it is what says the person must sign in again.
    return result.kind === "response" ? parseLookup(result.response) : { kind: "error" };
  } catch {
    return { kind: "offline" };
  }
}

/** Joins the Home the Invite is for. Pass `confirmLeave` once the person agreed to leave their current Home. */
export async function acceptInvite(token: string, confirmLeave: boolean): Promise<AcceptInviteResult> {
  try {
    const result = await authedRequest({
      url: `/invites/${encodeURIComponent(token)}/accept`,
      method: "POST",
      data: { confirmLeave },
    });
    if (result.kind === "not-signed-in") return result;
    const { response } = result;
    const dead = deadInvite(response);
    if (dead) return { kind: dead };
    if (response.status === 409) {
      const code = errorCode(response);
      if (code === "leaves current home") return { kind: "would-leave" };
      if (code === "already_here") return { kind: "already-here" };
      return { kind: "error" };
    }
    if (response.status !== 200) return { kind: "error" };
    const home = parseHome(response.data);
    return home ? { kind: "ok", home } : { kind: "error" };
  } catch {
    return { kind: "offline" };
  }
}
