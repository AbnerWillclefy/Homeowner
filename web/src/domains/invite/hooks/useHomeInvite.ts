import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createInvite } from "../api/api";
import { CreateInviteFailure, homeInviteKey, homeInviteQuery } from "../api/queries";

export type HomeInviteFailure = CreateInviteFailure["reason"];

/**
 * The Invite the Sheet shows, made when the Sheet first opens and kept in the query cache while it is valid, so
 * opening the Sheet again reuses it (see `homeInviteQuery`). `residents` is the Home's Resident count: a join moves it, so a used Invite is not reused. `residents` is null while the list has not loaded: no Invite is made until it is known, or the key would move and make a second. `enabled` is "the Sheet is open". `renew`
 * posts the current token to `POST /home/invites`, which stops that link working, writes the new Invite into the cache and
 * answers why it failed, or null on success; a failed renew keeps the old Invite on screen (the server rolled back, so it still works).
 * `failed` is only set while there is no Invite to show.
 */
export function useHomeInvite(homeId: string, residents: number | null, enabled: boolean) {
  const queryClient = useQueryClient();
  const options = homeInviteQuery(homeId, residents);
  const query = useQuery({ ...options, enabled: enabled && residents !== null });
  const { refetch } = query;

  const failed: HomeInviteFailure | null =
    query.data !== undefined || !query.error || query.isFetching ? null : query.error instanceof CreateInviteFailure ? query.error.reason : "error";

  const retry = useCallback(() => void refetch(), [refetch]);
  const current = query.data?.token;
  const renew = useCallback(async (): Promise<HomeInviteFailure | null> => {
    if (residents === null) return "error";
    const made = await createInvite(current);
    if (made.kind !== "ok") return made.kind;
    queryClient.setQueryData(homeInviteKey(homeId, residents), { token: made.token, expiresAt: made.expiresAt });
    return null;
  }, [queryClient, homeId, residents, current]);

  return { invite: query.data ?? null, failed, retry, renew };
}
