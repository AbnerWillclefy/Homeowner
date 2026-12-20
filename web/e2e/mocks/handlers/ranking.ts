import { empty, json, signedIn, type FakeApi } from "../api";

// Mirrors NormalizeNickname in backend/internal/users/name.go for what a spec needs: trim, control and format
// characters are invalid, 3 to 20 code points, a reserved word is taken like a used one.
const RESERVED = ["admin", "homeowner", "suporte", "support", "moderador", "sistema"];
const FORMAT_OR_CONTROL = /[\p{Cc}\p{Cf}]/u;

/**
 * The global ranking: `GET /ranking`, `PUT /me/nickname` and `DELETE /me/nickname`. `state.ranking` is the world the
 * ranking shows (the rows, the Resident's own among them when in the top 50, and `me`); the Resident is in it only while
 * `state.user.nickname` is set, like the API's opt-in. `state.rankingFailing` answers 500. Joining adds the own row at the end of the list.
 */
export function rankingHandlers(api: FakeApi): void {
  api.on(
    "GET /ranking",
    signedIn((_, state) => {
      if (state.rankingFailing) return json(500, { error: "internal" });
      const world = state.ranking ?? { rows: [], me: null };
      const joined = state.user.nickname !== undefined;
      const rename = <T extends { you: boolean; nickname: string }>(row: T): T => (row.you ? { ...row, nickname: state.user.nickname! } : row);
      return json(200, { rows: world.rows.filter((row) => joined || !row.you).map(rename), me: joined && world.me ? rename(world.me) : null });
    }),
  );

  api.on(
    "PUT /me/nickname",
    signedIn((request, state) => {
      const raw = (request.body as { nickname?: unknown } | null)?.nickname;
      const nickname = typeof raw === "string" ? raw.trim() : "";
      if (FORMAT_OR_CONTROL.test(nickname)) return json(400, { error: "nickname_invalid" });
      const length = Array.from(nickname).length;
      if (length < 3) return json(400, { error: "nickname_too_short" });
      if (length > 20) return json(400, { error: "nickname_too_long" });
      const world = (state.ranking ??= { rows: [], me: null });
      const used = world.rows.some((row) => !row.you && row.nickname.toLowerCase() === nickname.toLowerCase());
      if (used || RESERVED.includes(nickname.toLowerCase())) return json(409, { error: "nickname taken", code: "nickname_taken" });
      state.user.nickname = nickname;
      if (world.me === null) {
        const { tier, points } = state.rank ?? { tier: "bronze" as const, points: 0 };
        world.me = { position: world.rows.length + 1, nickname, tier, points, you: true };
        world.rows.push(world.me);
      }
      return json(200, { nickname });
    }),
  );

  api.on(
    "DELETE /me/nickname",
    signedIn((_, state) => {
      delete state.user.nickname;
      return empty(204);
    }),
  );
}
