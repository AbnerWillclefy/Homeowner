import { describe, expect, it } from "vitest";
import { createTestQueryClient } from "../../../shared/query/testing";
import type { Me } from "../../auth/api/meApi";
import { meKey } from "../../auth/api/queries";
import type { Ranking } from "./api";
import { clearNickname, saveNickname } from "./cacheWrites";
import { rankingKey } from "./queries";

const ME: Me = { id: "u1", email: "a@b.c", displayName: null, name: "Abner", photoUrl: null, initials: "A", avatarTone: "kitchen", nickname: "Abner" };
const OTHER = { position: 1, nickname: "Marina", tier: "diamond", points: 9, you: false } as const;
const OWN = { position: 7, nickname: "Abner", tier: "gold", points: 5, you: true } as const;

function seeded(ranking: Ranking = { rows: [OTHER, OWN], me: OWN }) {
  const client = createTestQueryClient();
  client.setQueryData(meKey, ME);
  client.setQueryData(rankingKey, ranking);
  return client;
}

describe("saveNickname", () => {
  it("puts the nickname in me, renames only the own rows and marks the ranking stale", async () => {
    const client = seeded();
    await saveNickname(client, "LavaTudo");
    expect(client.getQueryData<Me>(meKey)?.nickname).toBe("LavaTudo");
    expect(client.getQueryData<Ranking>(rankingKey)).toEqual({ rows: [OTHER, { ...OWN, nickname: "LavaTudo" }], me: { ...OWN, nickname: "LavaTudo" } });
    expect(client.getQueryState(rankingKey)?.isInvalidated).toBe(true);
  });

  it("opting in leaves a cached ranking with no own row as it was, for the read to fill", async () => {
    const client = seeded({ rows: [OTHER], me: null });
    await saveNickname(client, "LavaTudo");
    expect(client.getQueryData<Ranking>(rankingKey)).toEqual({ rows: [OTHER], me: null });
    expect(client.getQueryState(rankingKey)?.isInvalidated).toBe(true);
  });

  it("does nothing to a cache that holds no User or ranking yet", async () => {
    const client = createTestQueryClient();
    await saveNickname(client, "LavaTudo");
    expect(client.getQueryData(meKey)).toBeUndefined();
    expect(client.getQueryData(rankingKey)).toBeUndefined();
  });
});

describe("clearNickname", () => {
  it("empties the nickname in me and drops the own row from the cached ranking at once", async () => {
    const client = seeded();
    await clearNickname(client);
    expect(client.getQueryData<Me>(meKey)?.nickname).toBeNull();
    expect(client.getQueryData<Ranking>(rankingKey)).toEqual({ rows: [OTHER], me: null });
    expect(client.getQueryState(rankingKey)?.isInvalidated).toBe(true);
  });
});
