import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { useOnline } from "../../../shared/useOnline";
import { postRankSeen, TIERS, type Rank, type Tier } from "../api/api";
import { rankKey } from "../api/queries";
import { rankUpOf, type RankUp } from "../logic/rankUp";

/**
 * The rank-up moment to show now, or null. It is decided from the rank Today already read (`tier` above `seenTier`),
 * once per session per tier, and only online and `enabled` (on Today). When it plays, the tier shown is posted to
 * `POST /me/rank/seen` and the cache's `seenTier` follows on success only: after a failed post the cache stays as it
 * was and the next launch plays it again. Offline it does not play and nothing is posted; it plays when back online.
 * "Once per User" lives on the server, not in this device's storage.
 */
export function useRankUp(rank: Rank | null, enabled: boolean): { moment: RankUp | null; close(): void } {
  const queryClient = useQueryClient();
  const online = useOnline();
  const shown = useRef(new Set<Tier>());
  const [moment, setMoment] = useState<RankUp | null>(null);

  useEffect(() => {
    if (!enabled || !online || rank === null || moment !== null) return;
    const up = rankUpOf(rank, shown.current);
    if (up === null) return;
    shown.current.add(up.tier);
    setMoment(up);
    void postRankSeen(up.tier).then((result) => {
      if (result.kind !== "ok") return;
      queryClient.setQueryData<Rank>(rankKey, (old) =>
        old && TIERS.indexOf(up.tier) > TIERS.indexOf(old.seenTier) ? { ...old, seenTier: up.tier } : old,
      );
    });
  }, [rank, enabled, online, moment, queryClient]);

  const close = useCallback(() => setMoment(null), []);
  return { moment, close };
}
