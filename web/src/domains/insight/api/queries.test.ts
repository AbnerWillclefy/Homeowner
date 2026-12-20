import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiFailure } from "../../../shared/query/ApiFailure";
import { createTestQueryClient } from "../../../shared/query/testing";
import type { InsightResult } from "./api";

const getCurrentInsight = vi.fn<() => Promise<InsightResult>>();
vi.mock("./api", () => ({ getCurrentInsight: () => getCurrentInsight() }));

const { currentInsightKey, currentInsightQuery } = await import("./queries");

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
