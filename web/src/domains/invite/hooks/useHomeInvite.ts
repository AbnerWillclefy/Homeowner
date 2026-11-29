import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CreateInviteFailure, homeInviteQuery } from "../api/queries";

export type HomeInviteFailure = CreateInviteFailure["reason"];

/**
 * The Invite the Sheet shows, made when the Sheet first opens and kept in the query cache while it is valid, so
 * opening the Sheet again reuses it (see `homeInviteQuery`). `residents` is the Home's Resident count: a join moves it, so a used Invite is not reused. `enabled` is "the Sheet is open". `renew` replaces it
 * with a fresh one and answers why it failed, or null on success; a failed renew keeps the old Invite on screen.
 * `failed` is only set while there is no Invite to show.
 */
export function useHomeInvite(homeId: string, residents: number, enabled: boolean) {
  const queryClient = useQueryClient();
  const options = homeInviteQuery(homeId, residents);
  const query = useQuery({ ...options, enabled });
  const { refetch } = query;

  const failed: HomeInviteFailure | null =
    query.data !== undefined || !query.error || query.isFetching ? null : query.error instanceof CreateInviteFailure ? query.error.reason : "error";

  const retry = useCallback(() => void refetch(), [refetch]);
  const renew = useCallback(async (): Promise<HomeInviteFailure | null> => {
    try {
      await queryClient.fetchQuery({ ...homeInviteQuery(homeId, residents), staleTime: 0 });
      return null;
    } catch (error) {
      return error instanceof CreateInviteFailure ? error.reason : "error";
    }
  }, [queryClient, homeId, residents]);

  return { invite: query.data ?? null, failed, retry, renew };
}
