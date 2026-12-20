import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SESSION_KEY } from "../../auth/logic/session";
import { getHistory, getResident, getResidents, correctCompletion } from "./api";

function stubStorage(signedIn: boolean) {
  const data = new Map<string, string>();
  if (signedIn) {
    data.set(SESSION_KEY, JSON.stringify({ idToken: "id-1", refreshToken: "rt-1", expiresAt: Date.now() + 3600_000 }));
  }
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

const ROW = {
  id: "r1",
  you: true,
  name: "Abner",
  photoUrl: "https://cdn.test/u1.jpg",
  initials: "A",
  avatarTone: "kitchen",
  tier: "gold",
  streak: 3,
  doneToday: 2,
};
const body = (residents: unknown[]) => ({ date: "2026-10-19", residents });

beforeEach(() => stubStorage(true));
afterEach(() => vi.unstubAllGlobals());

describe("getResidents", () => {
  it("reads the date and the Residents from GET /home/residents", async () => {
    const fetch = stubFetch(Response.json(body([ROW])));
    expect(await getResidents()).toEqual({ kind: "ok", date: "2026-10-19", residents: [ROW] });
    expect(fetch.mock.calls[0]![0]).toBe("http://api.test/home/residents");
    expect(new Headers(fetch.mock.calls[0]![1]?.headers).get("Authorization")).toBe("Bearer id-1");
  });

  it("treats a missing or odd photoUrl as null", async () => {
    const { photoUrl: _drop, ...noPhoto } = ROW;
    stubFetch(
      Response.json(body([noPhoto, { ...ROW, id: "r2", photoUrl: 7 }, { ...ROW, id: "r3", photoUrl: "" }, { ...ROW, id: "r4", photoUrl: null }])),
    );
    const result = await getResidents();
    expect(result.kind === "ok" && result.residents.map((r) => r.photoUrl)).toEqual([null, null, null, null]);
  });

  it("reads a missing or odd Streak and count as 0, and a missing avatar as empty", async () => {
    const { streak: _s, doneToday: _d, initials: _i, avatarTone: _t, ...bare } = ROW;
    stubFetch(Response.json(body([bare, { ...ROW, id: "r2", streak: -1, doneToday: "2" }])));
    const result = await getResidents();
    expect(result.kind === "ok" && result.residents.map((r) => [r.streak, r.doneToday, r.initials, r.avatarTone])).toEqual([
      [0, 0, "", ""],
      [0, 0, "A", "kitchen"],
    ]);
  });

  it("reads the tier of each row, and a missing or unknown one as none", async () => {
    stubFetch(Response.json(body([ROW, { ...ROW, id: "r2", tier: "mythic" }, { ...ROW, id: "r3", tier: undefined }])));
    const result = await getResidents();
    expect(result.kind === "ok" && result.residents.map((r) => r.tier)).toEqual(["gold", null, null]);
  });

  it("leaves out checkedInToday, which an older API still sends", async () => {
    stubFetch(Response.json(body([{ ...ROW, checkedInToday: true }])));
    const result = await getResidents();
    expect(result.kind === "ok" && "checkedInToday" in result.residents[0]!).toBe(false);
    expect(result).toEqual({ kind: "ok", date: "2026-10-19", residents: [ROW] });
  });

  it("drops malformed rows and keeps the good ones", async () => {
    stubFetch(
      Response.json(
        body([
          null,
          "x",
          { ...ROW, id: 1 },
          { ...ROW, id: "r2", you: undefined },
          { ...ROW, id: "r3", name: 5 },
          { ...ROW, id: "r4", you: "yes" },
          { ...ROW, id: "r5", you: false },
        ]),
      ),
    );
    const result = await getResidents();
    expect(result.kind === "ok" && result.residents.map((r) => r.id)).toEqual(["r5"]);
  });

  it("is an empty list for no Residents and an error when the body is not the envelope", async () => {
    stubFetch(Response.json(body([])));
    expect(await getResidents()).toEqual({ kind: "ok", date: "2026-10-19", residents: [] });
    stubFetch(Response.json([ROW]));
    expect(await getResidents()).toEqual({ kind: "error" });
    stubFetch(Response.json({ residents: [] }));
    expect(await getResidents()).toEqual({ kind: "error" });
  });

  it("is none for 404 (no Home)", async () => {
    stubFetch(Response.json({ error: "no home" }, { status: 404 }));
    expect(await getResidents()).toEqual({ kind: "none" });
  });

  it("is an error for a server failure", async () => {
    stubFetch(Response.json({ error: "internal error" }, { status: 500 }));
    expect(await getResidents()).toEqual({ kind: "error" });
  });

  it("is not signed in without a session", async () => {
    stubStorage(false);
    stubFetch(Response.json(body([])));
    expect(await getResidents()).toEqual({ kind: "not-signed-in" });
  });

  it("is offline when the API cannot be reached", async () => {
    stubFetch(new TypeError("Failed to fetch"));
    expect(await getResidents()).toEqual({ kind: "offline" });
  });
});

const COMPLETION = {
  id: "c1",
  choreId: "ch1",
  choreName: "Clean the stove",
  category: "kitchen",
  completedAt: "2026-10-19T12:30:00Z",
  with: [{ id: "r2", name: "Bruna" }],
};
const DETAIL = {
  date: "2026-10-19",
  joinedAt: "2026-09-03",
  id: "r1",
  you: false,
  name: "Ana",
  photoUrl: null,
  initials: "A",
  avatarTone: "mint",
  tier: "platinum",
  streak: 11,
  doneLast30Days: 2,
  doneLast7Days: 1,
  days: [{ date: "2026-10-19", completions: [COMPLETION, { ...COMPLETION, id: "c2", with: [] }] }],
};

describe("getResident", () => {
  it("reads the header, the counts and the days as the API sends them", async () => {
    const fetch = stubFetch(Response.json(DETAIL));
    const result = await getResident("r1");
    expect(fetch.mock.calls[0]![0]).toMatch(/\/home\/residents\/r1$/);
    expect(result).toEqual({
      kind: "ok",
      resident: {
        date: "2026-10-19",
        joinedAt: "2026-09-03",
        id: "r1",
        you: false,
        name: "Ana",
        photoUrl: null,
        initials: "A",
        avatarTone: "mint",
        tier: "platinum",
        streak: 11,
        doneLast30Days: 2,
        doneLast7Days: 1,
        days: [
          {
            date: "2026-10-19",
            completions: [
              { id: "c1", choreName: "Clean the stove", category: "kitchen", completedAt: "2026-10-19T12:30:00Z", with: [{ id: "r2", name: "Bruna" }] },
              { id: "c2", choreName: "Clean the stove", category: "kitchen", completedAt: "2026-10-19T12:30:00Z", with: [] },
            ],
          },
        ],
      },
    });
  });

  it("reads the tier, and a missing or unknown one as none", async () => {
    stubFetch(Response.json({ ...DETAIL, tier: "mythic" }));
    expect(await getResident("r1")).toMatchObject({ resident: { tier: null } });
    stubFetch(Response.json({ ...DETAIL, tier: undefined }));
    expect(await getResident("r1")).toMatchObject({ resident: { tier: null } });
  });

  it("encodes the id into the path", async () => {
    const fetch = stubFetch(Response.json(DETAIL));
    await getResident("a/b");
    expect(fetch.mock.calls[0]![0]).toMatch(/\/home\/residents\/a%2Fb$/);
  });

  it("reads no days as an empty list", async () => {
    stubFetch(Response.json({ ...DETAIL, doneLast30Days: 0, days: [] }));
    const result = await getResident("r1");
    expect(result.kind === "ok" && result.resident.days).toEqual([]);
  });

  it("keeps a photo URL and reads a blank one as null", async () => {
    stubFetch(Response.json({ ...DETAIL, photoUrl: "https://cdn.test/a.jpg" }));
    const withPhoto = await getResident("r1");
    expect(withPhoto.kind === "ok" && withPhoto.resident.photoUrl).toBe("https://cdn.test/a.jpg");
    stubFetch(Response.json({ ...DETAIL, photoUrl: "" }));
    const blank = await getResident("r1");
    expect(blank.kind === "ok" && blank.resident.photoUrl).toBeNull();
  });

  it.each([
    ["days is not an array", { ...DETAIL, days: {} }],
    ["a day without a date", { ...DETAIL, days: [{ completions: [] }] }],
    ["a day without completions", { ...DETAIL, days: [{ date: "2026-10-19" }] }],
    ["with is not an array", { ...DETAIL, days: [{ date: "2026-10-19", completions: [{ ...COMPLETION, with: null }] }] }],
    ["a partner without a name", { ...DETAIL, days: [{ date: "2026-10-19", completions: [{ ...COMPLETION, with: [{ id: "r2" }] }] }] }],
    ["completedAt is not a date", { ...DETAIL, days: [{ date: "2026-10-19", completions: [{ ...COMPLETION, completedAt: "later" }] }] }],
    ["a Completion without a Chore name", { ...DETAIL, days: [{ date: "2026-10-19", completions: [{ ...COMPLETION, choreName: 3 }] }] }],
    ["a negative Streak", { ...DETAIL, streak: -1 }],
    ["a fractional count", { ...DETAIL, doneLast30Days: 1.5 }],
    ["a missing doneLast30Days", { ...DETAIL, doneLast30Days: undefined }],
    ["a missing doneLast7Days", { ...DETAIL, doneLast7Days: undefined }],
    ["a missing joinedAt", { ...DETAIL, joinedAt: undefined }],
    ["a joinedAt that is not a date", { ...DETAIL, joinedAt: "September" }],
    ["a missing date", { ...DETAIL, date: undefined }],
    ["a missing name", { ...DETAIL, name: undefined }],
    ["you is not a boolean", { ...DETAIL, you: "no" }],
    ["a body that is not an object", [DETAIL]],
  ])("is an error when %s", async (_name, body) => {
    stubFetch(Response.json(body));
    expect(await getResident("r1")).toEqual({ kind: "error" });
  });

  it("is not-found for 404 resident not found", async () => {
    stubFetch(Response.json({ error: "resident not found" }, { status: 404 }));
    expect(await getResident("r1")).toEqual({ kind: "not-found" });
  });

  it("is none for 404 no home, told apart by the error code", async () => {
    stubFetch(Response.json({ error: "no home" }, { status: 404 }));
    expect(await getResident("r1")).toEqual({ kind: "none" });
  });

  it("is not-found for a 404 whose body is unreadable", async () => {
    stubFetch(new Response("<html>", { status: 404 }));
    expect(await getResident("r1")).toEqual({ kind: "not-found" });
  });

  it("is an error for a server failure", async () => {
    stubFetch(Response.json({ error: "internal error" }, { status: 500 }));
    expect(await getResident("r1")).toEqual({ kind: "error" });
  });

  it("is not signed in without a session", async () => {
    stubStorage(false);
    stubFetch(Response.json(DETAIL));
    expect(await getResident("r1")).toEqual({ kind: "not-signed-in" });
  });

  it("is offline when the API cannot be reached", async () => {
    stubFetch(new TypeError("Failed to fetch"));
    expect(await getResident("r1")).toEqual({ kind: "offline" });
  });
});

describe("correctCompletion", () => {
  const AT = "2026-10-18T22:30:00.000Z";
  const reject = (status: number, error: string) => stubFetch(Response.json({ error }, { status }));

  it("sends PATCH /home/completions/{id} with the instant and reads the detail back", async () => {
    const fetch = stubFetch(Response.json(DETAIL));
    const result = await correctCompletion("c 1", { completedAt: AT });
    expect(result.kind === "ok" && result.resident.id).toBe("r1");
    expect(fetch.mock.calls[0]![0]).toBe("http://api.test/home/completions/c%201");
    expect(fetch.mock.calls[0]![1]?.method).toBe("PATCH");
    expect(JSON.parse(String(fetch.mock.calls[0]![1]?.body))).toEqual({ completedAt: AT });
  });

  it.each([
    [400, "in_future"],
    [400, "too_old"],
    [400, "before_task"],
    [400, "invalid_completed_at"],
    [400, "wrong_resident_count"],
    [400, "not_a_resident"],
    [400, "nothing_to_change"],
  ] as const)("is rejected with %i %s", async (status, code) => {
    reject(status, code);
    expect(await correctCompletion("c1", { completedAt: AT })).toEqual({ kind: "rejected", code });
  });

  it("sends only the fields it is given, so a Residents-only edit names no time", async () => {
    const fetch = stubFetch(Response.json(DETAIL));
    await correctCompletion("c1", { residentIds: ["r1", "r2"] });
    expect(JSON.parse(String(fetch.mock.calls[0]![1]?.body))).toEqual({ residentIds: ["r1", "r2"] });
  });

  it("is an error for a code a correction no longer has", async () => {
    reject(409, "not_yours");
    expect(await correctCompletion("c1", { completedAt: AT })).toEqual({ kind: "error" });
  });

  it("tells the two 404s apart", async () => {
    reject(404, "completion not found");
    expect(await correctCompletion("c1", { completedAt: AT })).toEqual({ kind: "not-found" });
    reject(404, "no home");
    expect(await correctCompletion("c1", { completedAt: AT })).toEqual({ kind: "none" });
  });

  it("is an error for an unknown code, a server failure or a body it cannot read", async () => {
    reject(400, "something_new");
    expect(await correctCompletion("c1", { completedAt: AT })).toEqual({ kind: "error" });
    reject(500, "internal error");
    expect(await correctCompletion("c1", { completedAt: AT })).toEqual({ kind: "error" });
    stubFetch(Response.json({ nonsense: true }));
    expect(await correctCompletion("c1", { completedAt: AT })).toEqual({ kind: "error" });
  });

  it("is not signed in without a session, and offline when the API cannot be reached", async () => {
    stubStorage(false);
    stubFetch(Response.json(DETAIL));
    expect(await correctCompletion("c1", { completedAt: AT })).toEqual({ kind: "not-signed-in" });
    stubStorage(true);
    stubFetch(new TypeError("Failed to fetch"));
    expect(await correctCompletion("c1", { completedAt: AT })).toEqual({ kind: "offline" });
  });
});

describe("getHistory", () => {
  const ENTRY = {
    id: "k1",
    choreId: "c1",
    choreName: "Lavar a louça",
    category: "kitchen",
    completedAt: "2030-01-15T12:00:00Z",
    completedOn: "2030-01-15",
    residents: [{ id: "r1", name: "Abner", photoUrl: null, initials: "A", avatarTone: "kitchen" }],
    editable: true,
  };
  const page = (over: Record<string, unknown> = {}) => ({ date: "2030-01-15", entries: [ENTRY], next: "abc", ...over });
  const urlOf = (fetch: ReturnType<typeof stubFetch>) => fetch.mock.calls[0]![0];

  it("reads the page, with the cursor", async () => {
    const fetch = stubFetch(Response.json(page()));
    expect(await getHistory()).toEqual({ kind: "ok", date: "2030-01-15", entries: [ENTRY], next: "abc" });
    expect(urlOf(fetch)).toBe("http://api.test/home/completions");
  });

  it("sends each filter and the cursor, and skips empty ones", async () => {
    const fetch = stubFetch(Response.json(page()));
    await getHistory({ resident: "r 1", category: "kitchen", chore: "", before: "abc" });
    const url = new URL(urlOf(fetch));
    expect(url.pathname).toBe("/home/completions");
    expect(Object.fromEntries(url.searchParams)).toEqual({ resident: "r 1", category: "kitchen", before: "abc" });
  });

  it("sends only the chore filter when it is the only one", async () => {
    const fetch = stubFetch(Response.json(page()));
    await getHistory({ chore: "c1" });
    expect(urlOf(fetch)).toBe("http://api.test/home/completions?chore=c1");
  });

  it("reads next: null as the last page, and a missing residents as nobody", async () => {
    const { residents: _drop, ...bare } = ENTRY;
    stubFetch(Response.json(page({ next: null, entries: [bare] })));
    const result = await getHistory();
    expect(result).toMatchObject({ kind: "ok", next: null });
    expect(result.kind === "ok" && result.entries[0]!.residents).toEqual([]);
  });

  it.each([
    ["no entries array", { date: "2030-01-15" }],
    ["an entry without a time", page({ entries: [{ ...ENTRY, completedAt: "soon" }] })],
    ["an entry without its day", page({ entries: [{ ...ENTRY, completedOn: "yesterday" }] })],
    ["a Resident without a name", page({ entries: [{ ...ENTRY, residents: [{ id: "r1" }] }] })],
    ["a cursor that is not text", page({ next: 5 })],
    ["a page that is not an object", []],
  ])("is an error for %s", async (_name, malformed) => {
    stubFetch(Response.json(malformed));
    expect(await getHistory()).toEqual({ kind: "error" });
  });

  it("maps 404 to none, 400 and 500 to error, and a network failure to offline", async () => {
    stubFetch(Response.json({ error: "no home" }, { status: 404 }));
    expect(await getHistory()).toEqual({ kind: "none" });
    stubFetch(Response.json({ error: "bad cursor" }, { status: 400 }));
    expect(await getHistory({ before: "x" })).toEqual({ kind: "error" });
    stubFetch(new Response("", { status: 500 }));
    expect(await getHistory()).toEqual({ kind: "error" });
    stubFetch(new TypeError("down"));
    expect(await getHistory()).toEqual({ kind: "offline" });
  });
});
