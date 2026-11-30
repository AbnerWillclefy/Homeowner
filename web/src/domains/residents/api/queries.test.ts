import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiFailure } from "../../../shared/query/ApiFailure";
import { createTestQueryClient } from "../../../shared/query/testing";
import { resident, residentDetail } from "../testing/fixtures";
import type { HistoryParams, HistoryResult, ResidentResult, ResidentsResult } from "./api";

const getResidents = vi.fn<() => Promise<ResidentsResult>>();
const getResident = vi.fn<(id: string) => Promise<ResidentResult>>();
const getHistory = vi.fn<(params: HistoryParams) => Promise<HistoryResult>>();
vi.mock("./api", () => ({ getHistory: (params: HistoryParams) => getHistory(params), getResidents: () => getResidents(), getResident: (id: string) => getResident(id) }));

const { historyKey, historyQuery, residentKey, residentsKey, residentQuery, residentsQuery } = await import("./queries");

describe("residentsQuery", () => {
  beforeEach(() => getResidents.mockReset());

  it("is keyed under the Home, so a join or leave clears it", () => {
    expect(residentsKey).toEqual(["home", "residents"]);
    expect(residentsQuery.queryKey).toEqual(["home", "residents"]);
  });

  it("returns the Residents", async () => {
    const list = [resident("r1", "Ana")];
    getResidents.mockResolvedValue({ kind: "ok", date: "2030-01-15", residents: list });
    expect(await createTestQueryClient().fetchQuery(residentsQuery)).toEqual(list);
  });

  it.each(["offline", "error", "not-signed-in"] as const)("throws an ApiFailure of kind %s", async (kind) => {
    getResidents.mockResolvedValue({ kind });
    const failure = await createTestQueryClient().fetchQuery(residentsQuery).catch((e: unknown) => e);
    expect(failure).toBeInstanceOf(ApiFailure);
    expect((failure as ApiFailure).kind).toBe(kind);
  });

  it("fails as an error when there is no Home, as the list did before", async () => {
    getResidents.mockResolvedValue({ kind: "none" });
    const failure = await createTestQueryClient().fetchQuery(residentsQuery).catch((e: unknown) => e);
    expect((failure as ApiFailure).kind).toBe("error");
  });
});

describe("residentQuery", () => {
  beforeEach(() => getResident.mockReset());

  it("has a key per Resident, under the list's key", () => {
    expect(residentKey("r1")).toEqual(["home", "residents", "r1"]);
    expect(residentQuery("r2").queryKey).toEqual(["home", "residents", "r2"]);
  });

  it("returns the Resident's page data", async () => {
    const detail = residentDetail("r1", "Ana");
    getResident.mockResolvedValue({ kind: "ok", resident: detail });
    const client = createTestQueryClient();
    expect(await client.fetchQuery(residentQuery("r1"))).toEqual(detail);
    expect(getResident).toHaveBeenCalledWith("r1");
  });

  it.each(["not-found", "none"] as const)("gives null as data for %s, not an error", async (kind) => {
    getResident.mockResolvedValue({ kind });
    const client = createTestQueryClient();
    expect(await client.fetchQuery(residentQuery("r1"))).toBeNull();
    expect(client.getQueryData(residentKey("r1"))).toBeNull();
  });

  it.each(["offline", "error", "not-signed-in"] as const)("throws an ApiFailure of kind %s", async (kind) => {
    getResident.mockResolvedValue({ kind });
    const failure = await createTestQueryClient().fetchQuery(residentQuery("r1")).catch((e: unknown) => e);
    expect(failure).toBeInstanceOf(ApiFailure);
    expect((failure as ApiFailure).kind).toBe(kind);
  });
});

describe("historyQuery", () => {
  beforeEach(() => getHistory.mockReset());
  const page = (next: string | null) => ({ kind: "ok" as const, date: "2030-01-15", entries: [], next });

  it("is keyed under the Home with the filters, so a filter change starts at page 1", () => {
    expect(historyKey).toEqual(["home", "completions"]);
    expect(historyQuery({ chore: "c1" }).queryKey).toEqual(["home", "completions", { chore: "c1" }]);
    expect(historyQuery({}).queryKey).not.toEqual(historyQuery({ chore: "c1" }).queryKey);
  });

  it("asks for the next page with the cursor of the last, and stops when it is null", async () => {
    getHistory.mockResolvedValueOnce(page("cur")).mockResolvedValueOnce(page(null));
    const client = createTestQueryClient();
    const options = historyQuery({ resident: "r1" });
    await client.fetchInfiniteQuery({ ...options, pages: 2 });
    expect(getHistory.mock.calls.map(([params]) => params)).toEqual([
      { resident: "r1", before: undefined },
      { resident: "r1", before: "cur" },
    ]);
    expect(options.getNextPageParam(page(null), [], undefined, [])).toBeUndefined();
  });

  it.each(["offline", "error", "none"] as const)("throws an ApiFailure for %s", async (kind) => {
    getHistory.mockResolvedValue({ kind });
    const failure = await createTestQueryClient().fetchInfiniteQuery(historyQuery({})).catch((e: unknown) => e);
    expect(failure).toBeInstanceOf(ApiFailure);
  });
});
