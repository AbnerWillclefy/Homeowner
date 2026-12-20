import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiFailure } from "../../../shared/query/ApiFailure";
import { createTestQueryClient } from "../../../shared/query/testing";
import type { InsightEntry, InsightHistoryResult, InsightResult } from "./api";

const getCurrentInsight = vi.fn<() => Promise<InsightResult>>();
const getInsightHistory = vi.fn<(before?: string) => Promise<InsightHistoryResult>>();
vi.mock("./api", () => ({ getCurrentInsight: () => getCurrentInsight(), getInsightHistory: (before?: string) => getInsightHistory(before) }));

const { currentInsightKey, currentInsightQuery, insightHistoryKey, insightHistoryQuery } = await import("./queries");

const INSIGHT = {
  weekStart: "2026-11-17",
  weekEnd: "2026-11-23",
  summary: { "en-US": "S", "pt-BR": "R" },
  recommendation: { "en-US": "I", "pt-BR": "D" },
  dismissed: false,
  createdAt: "2026-11-24T07:00:00Z",
};

describe("currentInsightQuery", () => {
  beforeEach(() => getCurrentInsight.mockReset());

  it("is keyed under the Home, so leaving or joining a Home forgets it", () => {
    expect(currentInsightKey).toEqual(["home", "insights", "current"]);
    expect(currentInsightQuery.queryKey).toEqual(currentInsightKey);
  });

  it("returns the insight", async () => {
    getCurrentInsight.mockResolvedValue({ kind: "ok", insight: INSIGHT });
    expect(await createTestQueryClient().fetchQuery(currentInsightQuery)).toEqual(INSIGHT);
  });

  it.each<InsightResult>([{ kind: "ok", insight: null }, { kind: "none" }])("returns null data for %o, not an error", async (result) => {
    getCurrentInsight.mockResolvedValue(result);
    const client = createTestQueryClient();
    expect(await client.fetchQuery(currentInsightQuery)).toBeNull();
    expect(client.getQueryData(currentInsightKey)).toBeNull();
  });

  it.each(["offline", "error", "not-signed-in"] as const)("throws an ApiFailure of kind %s", async (kind) => {
    getCurrentInsight.mockResolvedValue({ kind });
    await expect(createTestQueryClient().fetchQuery(currentInsightQuery)).rejects.toEqual(new ApiFailure(kind));
  });
});

const entry = (weekStart: string): InsightEntry => ({
  weekStart,
  weekEnd: weekStart,
  summary: { "en-US": "s", "pt-BR": "s" },
  recommendation: { "en-US": "r", "pt-BR": "r" },
  dismissed: false,
});

describe("insightHistoryQuery", () => {
  beforeEach(() => getInsightHistory.mockReset());

  it("is keyed under the Home", () => {
    expect(insightHistoryKey).toEqual(["home", "insights", "history"]);
  });

  it("passes each page's next as the following call's before, and stops at null", async () => {
    getInsightHistory.mockResolvedValueOnce({ kind: "ok", entries: [entry("2030-01-14")], next: "2030-01-14" });
    getInsightHistory.mockResolvedValueOnce({ kind: "ok", entries: [entry("2030-01-07")], next: null });
    const client = createTestQueryClient();
    await client.fetchInfiniteQuery({ ...insightHistoryQuery, pages: 2 });
    expect(getInsightHistory.mock.calls.map(([before]) => before)).toEqual([undefined, "2030-01-14"]);
  });

  it.each(["offline", "error", "not-signed-in"] as const)("throws an ApiFailure of kind %s", async (kind) => {
    getInsightHistory.mockResolvedValue({ kind });
    const failure = await createTestQueryClient().fetchInfiniteQuery(insightHistoryQuery).catch((e: unknown) => e);
    expect(failure).toBeInstanceOf(ApiFailure);
    expect((failure as ApiFailure).kind).toBe(kind);
  });
});
