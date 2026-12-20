import type { QueryClient } from "@tanstack/react-query";
import { meKey } from "../../auth/api/queries";
import type { Me } from "../../auth/api/meApi";
import { updateCached } from "../../../shared/query/cacheUpdate";
import type { Ranking, RankingRow } from "./api";
import { rankingKey } from "./queries";

/**
 * A nickname the API confirmed (never before: it can refuse): `GET /me` carries it, which is what decides the opted-in
 * state, and the ranking is read again for the position. Meanwhile a row of the Resident's own shows the new name.
 */
export async function saveNickname(client: QueryClient, nickname: string): Promise<void> {
  await client.cancelQueries({ queryKey: meKey, exact: true });
  client.setQueryData<Me>(meKey, (me) => (me === undefined ? me : { ...me, nickname }));
  const rename = (row: RankingRow): RankingRow => (row.you ? { ...row, nickname } : row);
  updateCached<Ranking>(client, rankingKey, ({ rows, me }) => ({ rows: rows.map(rename), me: me && rename(me) }));
  void client.invalidateQueries({ queryKey: rankingKey, exact: true });
}

/** After leaving: the own row goes from the cached ranking at once, and the next read confirms it. */
export async function clearNickname(client: QueryClient): Promise<void> {
  await client.cancelQueries({ queryKey: meKey, exact: true });
  client.setQueryData<Me>(meKey, (me) => (me === undefined ? me : { ...me, nickname: null }));
  updateCached<Ranking>(client, rankingKey, ({ rows }) => ({ rows: rows.filter((row) => !row.you), me: null }));
  void client.invalidateQueries({ queryKey: rankingKey, exact: true });
}
