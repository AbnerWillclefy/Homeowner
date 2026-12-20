import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SESSION_KEY } from "../../auth/logic/session";
import { getInsightHistory } from "./api";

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

const ENTRY = {
  weekStart: "2030-01-07",
  weekEnd: "2030-01-13",
  summary: { "en-US": "Last week.", "pt-BR": "Semana passada." },
  recommendation: { "en-US": "Try this.", "pt-BR": "Tente isto." },
  dismissed: true,
  createdAt: "2030-01-14T10:00:00Z",
};
const { createdAt: _drop, ...PARSED } = ENTRY;

beforeEach(() => stubStorage(true));
afterEach(() => vi.unstubAllGlobals());

describe("getInsightHistory", () => {
  it("reads the first page from GET /home/insights, a dismissed entry included", async () => {
    const fetch = stubFetch(Response.json({ entries: [ENTRY], next: "2030-01-07" }));
    expect(await getInsightHistory()).toEqual({ kind: "ok", entries: [PARSED], next: "2030-01-07" });
    expect(fetch.mock.calls[0]![0]).toBe("http://api.test/home/insights");
    expect(new Headers(fetch.mock.calls[0]![1]?.headers).get("Authorization")).toBe("Bearer id-1");
  });

  it("sends the cursor as before", async () => {
    const fetch = stubFetch(Response.json({ entries: [], next: null }));
    expect(await getInsightHistory("2030-01-07")).toEqual({ kind: "ok", entries: [], next: null });
    expect(fetch.mock.calls[0]![0]).toBe("http://api.test/home/insights?before=2030-01-07");
  });

  it.each([
    ["no entries list", { next: null }],
    ["a body that is not an object", []],
    ["an entry that is not an object", { entries: [7], next: null }],
    ["a bad weekStart", { entries: [{ ...ENTRY, weekStart: "Monday" }], next: null }],
    ["a missing weekEnd", { entries: [{ ...ENTRY, weekEnd: undefined }], next: null }],
    ["a summary without pt-BR", { entries: [{ ...ENTRY, summary: { "en-US": "x" } }], next: null }],
    ["a null recommendation", { entries: [{ ...ENTRY, recommendation: null }], next: null }],
    ["a dismissed that is not a boolean", { entries: [{ ...ENTRY, dismissed: "no" }], next: null }],
    ["a next that is not a day", { entries: [], next: "later" }],
    ["a missing next", { entries: [] }],
  ])("is an error for %s", async (_name, body) => {
    stubFetch(Response.json(body));
    expect(await getInsightHistory()).toEqual({ kind: "error" });
  });

  it("is an error for a non-200 answer", async () => {
    stubFetch(Response.json({ error: "invalid_cursor" }, { status: 400 }));
    expect(await getInsightHistory("x")).toEqual({ kind: "error" });
  });

  it("is offline when the request fails", async () => {
    stubFetch(new TypeError("network"));
    expect(await getInsightHistory()).toEqual({ kind: "offline" });
  });

  it("is not-signed-in without a session", async () => {
    stubStorage(false);
    stubFetch(Response.json({ entries: [], next: null }));
    expect(await getInsightHistory()).toEqual({ kind: "not-signed-in" });
  });
});
