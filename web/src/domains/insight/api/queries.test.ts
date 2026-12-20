import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiFailure } from "../../../shared/query/ApiFailure";
import { createTestQueryClient } from "../../../shared/query/testing";
import type { InsightEntry, InsightHistoryResult } from "./api";

const getInsightHistory = vi.fn<(before?: string) => Promise<InsightHistoryResult>>();
vi.mock("./api", () => ({ getInsightHistory: (before?: string) => getInsightHistory(before) }));

const { insightHistoryKey, insightHistoryQuery } = await import("./queries");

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
