import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiFailure } from "../../../shared/query/ApiFailure";
import { createTestQueryClient } from "../../../shared/query/testing";
import type { RankResult } from "./api";

const getRank = vi.fn<() => Promise<RankResult>>();
vi.mock("./api", () => ({ getRank: () => getRank() }));

const { rankKey, rankQuery } = await import("./queries");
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
