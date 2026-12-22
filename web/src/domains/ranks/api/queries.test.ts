import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiFailure } from "../../../shared/query/ApiFailure";
import { createTestQueryClient } from "../../../shared/query/testing";
import type { Ranking, RankingResult, RankResult } from "./api";

const getRank = vi.fn<() => Promise<RankResult>>();
const getRanking = vi.fn<() => Promise<RankingResult>>();
vi.mock("./api", () => ({ getRank: () => getRank(), getRanking: () => getRanking() }));

const { rankKey, rankQuery, rankingKey, rankingQuery } = await import("./queries");
const RANK = { points: 0, tier: "bronze", nextTier: "silver", toNextTier: 500, protectedUntil: null, seenTier: "bronze" } as const;

describe("rankQuery", () => {
  beforeEach(() => getRank.mockReset());

  it("is keyed under the User, not a Home, so a change of Home keeps it", () => {
    expect(rankKey).toEqual(["me", "rank"]);
    expect(rankQuery.queryKey).toEqual(rankKey);
  });

  it("returns the rank, no points included", async () => {
    getRank.mockResolvedValue({ kind: "ok", rank: RANK });
    expect(await createTestQueryClient().fetchQuery(rankQuery)).toEqual(RANK);
  });

  it.each(["offline", "error", "not-signed-in"] as const)("throws an ApiFailure of kind %s", async (kind) => {
    getRank.mockResolvedValue({ kind });
    const failure = await createTestQueryClient().fetchQuery(rankQuery).catch((e: unknown) => e);
    expect(failure).toBeInstanceOf(ApiFailure);
    expect((failure as ApiFailure).kind).toBe(kind);
  });
});

describe("rankingQuery", () => {
  beforeEach(() => getRanking.mockReset());

  it("is its own entry, outside `me`", () => {
    expect(rankingKey).toEqual(["ranking"]);
    expect(rankingQuery.queryKey).toEqual(rankingKey);
  });

  it("returns the ranking", async () => {
    const ranking: Ranking = { rows: [{ position: 1, nickname: "Marina", tier: "gold", points: 10, you: false }], me: null };
    getRanking.mockResolvedValue({ kind: "ok", ranking });
    expect(await createTestQueryClient().fetchQuery(rankingQuery)).toEqual(ranking);
  });

  it.each(["offline", "error", "not-signed-in"] as const)("throws an ApiFailure of kind %s", async (kind) => {
    getRanking.mockResolvedValue({ kind });
    const failure = await createTestQueryClient().fetchQuery(rankingQuery).catch((e: unknown) => e);
    expect(failure).toBeInstanceOf(ApiFailure);
    expect((failure as ApiFailure).kind).toBe(kind);
  });
});
