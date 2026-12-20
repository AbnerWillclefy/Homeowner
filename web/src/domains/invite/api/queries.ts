import { queryOptions } from "@tanstack/react-query";
import { ApiFailure } from "../../../shared/query/ApiFailure";
import { createInvite, lookupInvite, type CreateInviteResult } from "./api";

/**
 * `GET /invites/{token}`: whether an Invite can be used. It runs signed out, and it is not under the Home's key,
 * so neither a join or leave nor the signed-in to signed-out clear (ADR 0013) takes it away.
 */
/** @internal used only by tests or e2e/ */
export const inviteKey = (token: string) => ["invites", token] as const;

/**
 * What the lookup found: `valid`, or a dead Invite (`not-found`, `used`, `expired`), all of which are data. Only
 * `offline` and `error` throw an `ApiFailure`.
 */
export const inviteQuery = (token: string) =>
  queryOptions({
    queryKey: inviteKey(token),
    queryFn: async () => {
      const result = await lookupInvite(token);
      if (result.kind === "offline" || result.kind === "error") throw new ApiFailure(result.kind);
      return result;
    },
  });

/** Why an Invite could not be made: `createInvite`'s failures other than success. */
export class CreateInviteFailure extends Error {
  readonly reason: Exclude<CreateInviteResult["kind"], "ok">;

  constructor(reason: CreateInviteFailure["reason"]) {
    super(reason);
    this.name = "CreateInviteFailure";
    this.reason = reason;
  }
}

/**
 * The Invite a Resident made from the Home tab, kept under the Home's key so this Resident's own join or leave clears it
 * (ADR 0013). The Residents count is in the key too: someone using the link changes it, and an Invite is single-use, so
 * the used one must not be shown again.
 */
/** @internal used only by tests or e2e/ */
export const homeInviteKey = (homeId: string, residents: number | null) => ["home", homeId, "invite", residents] as const;

/** An Invite is valid 7 days (`invites.Validity`); the cache keeps it that long, so reopening the Sheet never makes another. */
const INVITE_VALIDITY_MS = 7 * 86_400_000;

/**
 * The Invite the Sheet shows: made once by `POST /home/invites`, then reused while it is valid, so reopening the Sheet
 * saves a POST. `staleTime` runs to `expiresAt`, so a reopen reuses it and an expired one is made again. "Criar um
 * link novo" does not go through here: `useHomeInvite.renew` posts the old token and writes the answer into this key.
 * Never retried: a POST that made an Invite must not make a second.
 *
 * shortcut: the Invite lives in memory only (the server keeps just the token's hash), so a reload or a new device makes
 * a new link; past 10 open Invites the server retires the oldest, so this never locks a Home out.
 */
export const homeInviteQuery = (homeId: string, residents: number | null) =>
  queryOptions({
    queryKey: homeInviteKey(homeId, residents),
    queryFn: async () => {
      const made = await createInvite();
      if (made.kind !== "ok") throw new CreateInviteFailure(made.kind);
      return { token: made.token, expiresAt: made.expiresAt };
    },
    // Counted from when the answer arrived (`dataUpdatedAt`), which is how TanStack measures a staleTime.
    staleTime: (query) => (query.state.data ? Math.max(0, Date.parse(query.state.data.expiresAt) - query.state.dataUpdatedAt) : 0),
    gcTime: INVITE_VALIDITY_MS,
    retry: false,
  });
