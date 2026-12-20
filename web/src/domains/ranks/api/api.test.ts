import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SESSION_KEY } from "../../auth/logic/session";
import { getRank, postRankSeen } from "./api";

function stubStorage(signedIn: boolean) {
  const data = new Map<string, string>();
  if (signedIn) data.set(SESSION_KEY, JSON.stringify({ idToken: "id-1", refreshToken: "rt-1", expiresAt: Date.now() + 3600_000 }));
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  });
}

function stubFetch(response: Response | Error) {
  const fn = vi.fn(async (_url: string, _init?: RequestInit) => {
    if (response instanceof Error) throw response;
    return response;
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

const BODY = { date: "2030-01-15", points: 1760, tier: "gold", nextTier: "platinum", toNextTier: 1240, protectedUntil: null, seenTier: "gold" };

beforeEach(() => stubStorage(true));
afterEach(() => vi.unstubAllGlobals());

describe("getRank", () => {
  it("reads GET /me/rank with the session", async () => {
    const fetch = stubFetch(Response.json(BODY));
    expect(await getRank()).toEqual({
      kind: "ok",
      rank: { points: 1760, tier: "gold", nextTier: "platinum", toNextTier: 1240, protectedUntil: null, seenTier: "gold" },
    });
    expect(fetch.mock.calls[0]![0]).toBe("http://api.test/me/rank");
    expect(new Headers(fetch.mock.calls[0]![1]?.headers).get("Authorization")).toBe("Bearer id-1");
  });

  it("reads Diamond, with no next tier, and a protection date", async () => {
    stubFetch(Response.json({ ...BODY, tier: "diamond", nextTier: null, toNextTier: null, protectedUntil: "2030-01-20", seenTier: "gold" }));
    expect(await getRank()).toEqual({
      kind: "ok",
      rank: { points: 1760, tier: "diamond", nextTier: null, toNextTier: null, protectedUntil: "2030-01-20", seenTier: "gold" },
    });
  });

  it("reads no points", async () => {
    stubFetch(Response.json({ ...BODY, points: 0, tier: "bronze", nextTier: "silver", toNextTier: 500 }));
    const result = await getRank();
    expect(result).toMatchObject({ kind: "ok", rank: { points: 0, tier: "bronze" } });
  });

  it("is an error for a body that is not JSON", async () => {
    stubFetch(new Response("<html>", { status: 200 }));
    expect(await getRank()).toEqual({ kind: "error" });
  });

  it.each([
    ["an unknown tier", { ...BODY, tier: "mythic" }],
    ["negative points", { ...BODY, points: -1 }],
    ["fractional points", { ...BODY, points: 1.5 }],
    ["a next tier with no distance", { ...BODY, toNextTier: null }],
    ["a distance with no next tier", { ...BODY, nextTier: null }],
    ["an unknown next tier", { ...BODY, nextTier: "mythic" }],
    ["an unknown seen tier", { ...BODY, seenTier: "mythic" }],
    ["no seen tier", { ...BODY, seenTier: undefined }],
    ["an array", []],
    ["null", null],
  ])("is an error for %s", async (_name, body) => {
    stubFetch(Response.json(body));
    expect(await getRank()).toEqual({ kind: "error" });
  });

  it("drops a protection date that is not a day", async () => {
    stubFetch(Response.json({ ...BODY, protectedUntil: "soon" }));
    expect(await getRank()).toMatchObject({ rank: { protectedUntil: null } });
  });

  it("is an error for a failed status, offline for a network error, not-signed-in without a session", async () => {
    stubFetch(Response.json({ error: "down" }, { status: 500 }));
    expect(await getRank()).toEqual({ kind: "error" });
    stubFetch(new Error("network"));
    expect(await getRank()).toEqual({ kind: "offline" });
    stubStorage(false);
    stubFetch(Response.json(BODY));
    expect(await getRank()).toEqual({ kind: "not-signed-in" });
  });
});

describe("postRankSeen", () => {
  it("posts the tier shown to POST /me/rank/seen", async () => {
    const fetch = stubFetch(new Response(null, { status: 204 }));
    expect(await postRankSeen("platinum")).toEqual({ kind: "ok" });
    expect(fetch.mock.calls[0]![0]).toBe("http://api.test/me/rank/seen");
    expect(fetch.mock.calls[0]![1]?.method).toBe("POST");
    expect(JSON.parse(String(fetch.mock.calls[0]![1]?.body))).toEqual({ tier: "platinum" });
  });

  it("is an error for 409, offline for a network error", async () => {
    stubFetch(Response.json({ error: "tier_not_reached" }, { status: 409 }));
    expect(await postRankSeen("diamond")).toEqual({ kind: "error" });
    stubFetch(new Error("network"));
    expect(await postRankSeen("diamond")).toEqual({ kind: "offline" });
  });
});
