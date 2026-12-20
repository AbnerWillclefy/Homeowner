import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SESSION_KEY } from "../../auth/logic/session";
import { deleteNickname, getRank, getRanking, postRankSeen, putNickname } from "./api";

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

const ROW = { position: 1, nickname: "Marina", tier: "diamond", points: 12480, you: false };
const ME = { position: 312, nickname: "Abner", tier: "gold", points: 3120, you: true };

describe("getRanking", () => {
  it("reads GET /ranking with the session", async () => {
    const fetch = stubFetch(Response.json({ rows: [ROW], me: ME }));
    expect(await getRanking()).toEqual({ kind: "ok", ranking: { rows: [ROW], me: ME } });
    expect(fetch.mock.calls[0]![0]).toBe("http://api.test/ranking");
    expect(new Headers(fetch.mock.calls[0]![1]?.headers).get("Authorization")).toBe("Bearer id-1");
  });

  it("reads me as null when not opted in", async () => {
    stubFetch(Response.json({ rows: [ROW], me: null }));
    expect(await getRanking()).toEqual({ kind: "ok", ranking: { rows: [ROW], me: null } });
  });

  it("keeps only the five keys of a row, so a field added to the body never reaches a component", async () => {
    stubFetch(Response.json({ rows: [{ ...ROW, name: "Marina Souza", photoUrl: "https://x/p.jpg" }], me: { ...ME, homeName: "Casa" } }));
    const result = await getRanking();
    expect(result).toEqual({ kind: "ok", ranking: { rows: [ROW], me: ME } });
  });

  it.each([
    ["a row with no nickname", { rows: [{ ...ROW, nickname: undefined }], me: null }],
    ["a row with no points", { rows: [{ ...ROW, points: undefined }], me: null }],
    ["a row with no position", { rows: [{ ...ROW, position: undefined }], me: null }],
    ["a row with no you", { rows: [{ ...ROW, you: undefined }], me: null }],
    ["a row with an unknown tier", { rows: [{ ...ROW, tier: "mythic" }], me: null }],
    ["a row with fractional points", { rows: [{ ...ROW, points: 1.5 }], me: null }],
    ["a row at position 0", { rows: [{ ...ROW, position: 0 }], me: null }],
    ["a malformed own row", { rows: [ROW], me: { ...ME, tier: 3 } }],
    ["no me key", { rows: [ROW] }],
    ["rows that is not a list", { rows: "x", me: null }],
    ["more than 50 rows", { rows: Array.from({ length: 51 }, () => ROW), me: null }],
    ["null", null],
  ])("is an error for %s", async (_name, body) => {
    stubFetch(Response.json(body));
    expect(await getRanking()).toEqual({ kind: "error" });
  });

  it("is an error for a failed status, offline for a network error, not-signed-in without a session", async () => {
    stubFetch(Response.json({ error: "down" }, { status: 500 }));
    expect(await getRanking()).toEqual({ kind: "error" });
    stubFetch(new Error("network"));
    expect(await getRanking()).toEqual({ kind: "offline" });
    stubStorage(false);
    stubFetch(Response.json({ rows: [], me: null }));
    expect(await getRanking()).toEqual({ kind: "not-signed-in" });
  });
});

describe("putNickname", () => {
  it("sends PUT /me/nickname and returns the stored nickname", async () => {
    const fetch = stubFetch(Response.json({ nickname: "LavaTudo" }));
    expect(await putNickname("LavaTudo")).toEqual({ kind: "ok", nickname: "LavaTudo" });
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe("http://api.test/me/nickname");
    expect(init?.method).toBe("PUT");
    expect(JSON.parse(String(init?.body))).toEqual({ nickname: "LavaTudo" });
  });

  it.each([
    [400, { error: "nickname_too_short" }, "nickname_too_short"],
    [400, { error: "nickname_too_long" }, "nickname_too_long"],
    [400, { error: "nickname_invalid" }, "nickname_invalid"],
    [409, { error: "nickname taken", code: "nickname_taken" }, "nickname_taken"],
  ])("maps %s %j to %s", async (status, body, kind) => {
    stubFetch(Response.json(body, { status }));
    expect(await putNickname("x")).toEqual({ kind });
  });

  it.each([
    ["a 200 with no nickname", Response.json({})],
    ["a 200 that is not JSON", new Response("<html>", { status: 200 })],
    ["a 400 with an unknown code", Response.json({ error: "other" }, { status: 400 })],
    ["a 409 with an unknown code", Response.json({ code: "other" }, { status: 409 })],
    ["a 500", Response.json({ error: "down" }, { status: 500 })],
  ])("is an error for %s", async (_name, response) => {
    stubFetch(response);
    expect(await putNickname("Abner")).toEqual({ kind: "error" });
  });

  it("is offline for a network error and not-signed-in without a session", async () => {
    stubFetch(new Error("network"));
    expect(await putNickname("Abner")).toEqual({ kind: "offline" });
    stubStorage(false);
    stubFetch(Response.json({ nickname: "Abner" }));
    expect(await putNickname("Abner")).toEqual({ kind: "not-signed-in" });
  });
});

describe("deleteNickname", () => {
  it("sends DELETE /me/nickname and is ok on 204", async () => {
    const fetch = stubFetch(new Response(null, { status: 204 }));
    expect(await deleteNickname()).toEqual({ kind: "ok" });
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe("http://api.test/me/nickname");
    expect(init?.method).toBe("DELETE");
  });

  it("is an error for another status, offline for a network error, not-signed-in without a session", async () => {
    stubFetch(Response.json({ error: "down" }, { status: 500 }));
    expect(await deleteNickname()).toEqual({ kind: "error" });
    stubFetch(Response.json({}, { status: 200 }));
    expect(await deleteNickname()).toEqual({ kind: "error" });
    stubFetch(new Error("network"));
    expect(await deleteNickname()).toEqual({ kind: "offline" });
    stubStorage(false);
    stubFetch(new Response(null, { status: 204 }));
    expect(await deleteNickname()).toEqual({ kind: "not-signed-in" });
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
