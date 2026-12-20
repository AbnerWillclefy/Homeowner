import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SESSION_KEY } from "../../auth/logic/session";
import { dismissInsight, getCurrentInsight } from "./api";

function stubStorage() {
  const data = new Map<string, string>([[SESSION_KEY, JSON.stringify({ idToken: "id-1", refreshToken: "rt-1", expiresAt: Date.now() + 3600_000 })]]);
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

const ENTRY = {
  weekStart: "2026-11-17",
  weekEnd: "2026-11-23",
  summary: { "en-US": "Summary", "pt-BR": "Resumo" },
  recommendation: { "en-US": "Idea", "pt-BR": "Ideia" },
  dismissed: false,
  createdAt: "2026-11-24T07:00:00Z",
};

beforeEach(stubStorage);
afterEach(() => vi.unstubAllGlobals());

describe("getCurrentInsight", () => {
  it("reads the entry from GET /home/insights/current with the session", async () => {
    const fetch = stubFetch(Response.json(ENTRY));
    expect(await getCurrentInsight()).toEqual({ kind: "ok", insight: ENTRY });
    expect(fetch.mock.calls[0]![0]).toBe("http://api.test/home/insights/current");
    expect(new Headers(fetch.mock.calls[0]![1]?.headers).get("Authorization")).toBe("Bearer id-1");
  });

  it("reads the JSON value null as no insight", async () => {
    stubFetch(Response.json(null));
    expect(await getCurrentInsight()).toEqual({ kind: "ok", insight: null });
  });

  it("is none on 404 and an error on another status", async () => {
    stubFetch(new Response("{}", { status: 404 }));
    expect(await getCurrentInsight()).toEqual({ kind: "none" });
    stubFetch(new Response("{}", { status: 500 }));
    expect(await getCurrentInsight()).toEqual({ kind: "error" });
  });

  it("is offline when the request throws", async () => {
    stubFetch(new TypeError("Failed to fetch"));
    expect(await getCurrentInsight()).toEqual({ kind: "offline" });
  });

  it.each([
    ["a body that is not JSON", new Response("<html>", { status: 200 })],
    ["a string", Response.json("hello")],
    ["a missing summary", Response.json({ ...ENTRY, summary: undefined })],
    ["a summary missing a language", Response.json({ ...ENTRY, summary: { "en-US": "Summary" } })],
    ["an empty recommendation text", Response.json({ ...ENTRY, recommendation: { "en-US": "", "pt-BR": "Ideia" } })],
    ["a malformed week", Response.json({ ...ENTRY, weekStart: "17/11" })],
    ["a dismissed that is not a boolean", Response.json({ ...ENTRY, dismissed: "no" })],
  ])("is an error for %s", async (_name, response) => {
    stubFetch(response);
    expect(await getCurrentInsight()).toEqual({ kind: "error" });
  });
});

describe("dismissInsight", () => {
  it("posts to the week's dismiss route and is ok on 204", async () => {
    const fetch = stubFetch(new Response(null, { status: 204 }));
    expect(await dismissInsight("2026-11-17")).toEqual({ kind: "ok" });
    expect(fetch.mock.calls[0]![0]).toBe("http://api.test/home/insights/2026-11-17/dismiss");
    expect(fetch.mock.calls[0]![1]?.method).toBe("POST");
  });

  it.each([404, 400, 500])("is an error on %i", async (status) => {
    stubFetch(Response.json({ error: "not_found" }, { status }));
    expect(await dismissInsight("2026-11-17")).toEqual({ kind: "error" });
  });

  it("is an error when a 200 answers instead of the 204", async () => {
    stubFetch(Response.json({}));
    expect(await dismissInsight("2026-11-17")).toEqual({ kind: "error" });
  });

  it("is offline when the request throws", async () => {
    stubFetch(new TypeError("Failed to fetch"));
    expect(await dismissInsight("2026-11-17")).toEqual({ kind: "offline" });
  });
});
