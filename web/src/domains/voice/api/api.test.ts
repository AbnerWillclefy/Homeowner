import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SESSION_KEY } from "../../auth/logic/session";
import { getVoiceAllowance, interpret, parseInterpretation, type VoiceAction } from "./api";

const BODY = {
  name: "Water the plants",
  category: "garden",
  demands: [],
  baseEffort: 2,
  importance: "normal",
  people: 1,
  intervalDays: 7,
  allowedWeekdays: [],
  buildsUp: false,
};
const create = { kind: "create_chore", choreName: "Water the plants", request: { method: "POST", path: "/home/chores", body: BODY } };
const edit = { kind: "edit_chore", choreId: "c1", choreName: "Mop", changed: ["name"], request: { method: "PUT", path: "/home/chores/c1", body: BODY } };
const task = { kind: "refuse", taskId: "t1", choreId: "c1", choreName: "Mop", request: { method: "POST", path: "/home/tasks/t1/refuse" } };
const record = { kind: "record", choreId: "c1", choreName: "Mop", on: "2026-11-24", people: [["r1"], ["r2", "r3"]], heldBy: ["r4"], alreadyRecorded: false };
const answer = (actions: unknown[], status = "ok") => ({ status, actions, remaining: 9 });

describe("parseInterpretation", () => {
  it("reads create, edit, task and record actions", () => {
    const parsed = parseInterpretation(answer([create, edit, task, record]));
    expect(parsed?.actions.map((a) => a.kind)).toEqual(["create_chore", "edit_chore", "refuse", "record"]);
    expect(parsed?.actions[2]).toEqual({ kind: "refuse", taskId: "t1", choreName: "Mop" });
    expect(parsed?.actions[3]).toEqual({ kind: "record", choreId: "c1", choreName: "Mop", on: "2026-11-24", people: [["r1"], ["r2", "r3"]], heldBy: ["r4"], alreadyRecorded: false });
  });

  it("reads a record without heldBy or alreadyRecorded as none and false, and the partial status", () => {
    const bare = { kind: "record", choreId: "c1", choreName: "Mop", on: "2026-11-24", people: [["r1"]] };
    const parsed = parseInterpretation(answer([bare], "partial"));
    expect(parsed?.status).toBe("partial");
    expect(parsed?.actions[0]).toMatchObject({ heldBy: [], alreadyRecorded: false });
  });

  it("reads openedOn on a Task action and lastDone on a record or edit, and leaves them off when absent", () => {
    const parsed = parseInterpretation(answer([{ ...task, openedOn: "2026-11-23" }, { ...record, lastDone: "2026-11-20" }, { ...edit, lastDone: "2026-11-21" }, task]));
    expect(parsed?.actions[0]).toEqual({ kind: "refuse", taskId: "t1", choreName: "Mop", openedOn: "2026-11-23" });
    expect(parsed?.actions[1]).toMatchObject({ kind: "record", lastDone: "2026-11-20" });
    expect(parsed?.actions[2]).toMatchObject({ kind: "edit_chore", lastDone: "2026-11-21" });
    expect(parsed?.actions[3]).not.toHaveProperty("openedOn");
  });

  it("drops a stray accept from an older server and keeps the other actions", () => {
    const stray = { kind: "accept", taskId: "t1", choreName: "Mop" };
    const parsed = parseInterpretation(answer([stray, task, stray]));
    expect(parsed?.actions).toEqual([{ kind: "refuse", taskId: "t1", choreName: "Mop" }]);
    expect(parseInterpretation(answer([{ kind: "teleport", taskId: "t1", choreName: "Mop" }]))).toBeNull();
  });

  it("reads notUnderstood, and none as an empty list", () => {
    expect(parseInterpretation({ ...answer([record], "partial"), notUnderstood: ["a cozinha"] })?.notUnderstood).toEqual(["a cozinha"]);
    expect(parseInterpretation(answer([record]))?.notUnderstood).toEqual([]);
  });

  it("turns candidate records into a choice", () => {
    const [parsed] = parseInterpretation(answer([{ kind: "record", candidates: [record, { ...record, choreId: "c2" }] }]))?.actions ?? [];
    expect(parsed?.kind === "choice" && parsed.candidates.map((c) => c.kind === "record" && c.choreId)).toEqual(["c1", "c2"]);
  });

  it("turns candidates into a choice", () => {
    const choice = { kind: "edit_chore", candidates: [edit, { ...edit, choreId: "c2" }] };
    const [parsed] = parseInterpretation(answer([choice]))?.actions ?? [];
    expect(parsed?.kind).toBe("choice");
    expect(parsed?.kind === "choice" && parsed.candidates.map((c) => c.kind === "edit_chore" && c.choreId)).toEqual(["c1", "c2"]);
  });

  it.each([
    ["an unknown kind", answer([{ ...task, kind: "delete_chore" }])],
    ["an unknown status", answer([], "maybe")],
    ["an unknown changed field", answer([{ ...edit, changed: ["secret"] }])],
    ["a Chore body of the wrong shape", answer([{ ...create, request: { body: { name: 1 } } }])],
    ["a complete task, which the API no longer sends", answer([{ ...task, kind: "complete" }])],
    ["a record whose day is not a string", answer([{ ...record, on: 5 }])],
    ["a record slot that is not a list of strings", answer([{ ...record, people: [["r1"], [2]] }])],
    ["a record with people that is not a list of lists", answer([{ ...record, people: ["r1"] }])],
    ["a record whose heldBy holds a number", answer([{ ...record, heldBy: [1] }])],
    ["a Task whose openedOn is not a string", answer([{ ...task, openedOn: 5 }])],
    ["a record whose lastDone is not a string", answer([{ ...record, lastDone: 5 }])],
    ["an edit whose lastDone is not a string", answer([{ ...edit, lastDone: 5 }])],
    ["a notUnderstood holding a number", { ...answer([record], "partial"), notUnderstood: ["x", 1] }],
    ["a notUnderstood that is not a list", { ...answer([record], "partial"), notUnderstood: "x" }],
    ["a record without a Chore id", answer([{ ...record, choreId: undefined }])],
    ["a task without an id", answer([{ ...task, taskId: undefined }])],
    ["candidates nested in candidates", answer([{ kind: "x", candidates: [{ kind: "x", candidates: [task] }] }])],
  ])("rejects %s", (_name, body) => {
    expect(parseInterpretation(body)).toBeNull();
  });
});

describe("interpret", () => {
  beforeEach(() => {
    const data = new Map([[SESSION_KEY, JSON.stringify({ idToken: "id-1", refreshToken: "rt-1", expiresAt: Date.now() + 3600_000 })]]);
    vi.stubGlobal("localStorage", { getItem: (k: string) => data.get(k) ?? null, setItem: () => {}, removeItem: () => {} });
  });
  afterEach(() => vi.unstubAllGlobals());

  const reply = (response: Response | Error) => {
    const fn = vi.fn(async (_url: string, _init?: RequestInit) => {
      if (response instanceof Error) throw response;
      return response;
    });
    vi.stubGlobal("fetch", fn);
    return fn;
  };

  it("posts the transcript, locale and the earlier turns as JSON, each action as the API sent it", async () => {
    const fetch = reply(Response.json(answer([create])));
    const parsed = parseInterpretation(answer([create, edit, task, record, { kind: "record", candidates: [record] }]))!.actions as VoiceAction[];
    expect((await interpret("regar", "pt-BR", [{ transcript: "antes", actions: parsed }])).kind).toBe("ok");
    const sent = JSON.parse(String(fetch.mock.calls[0]![1]?.body)) as { history: { transcript: string; actions: unknown[] }[] };
    expect(sent.history).toEqual([
      {
        transcript: "antes",
        actions: [
          { kind: "create_chore", choreName: "Water the plants", request: { body: BODY } },
          { kind: "edit_chore", choreId: "c1", choreName: "Mop", changed: ["name"], request: { body: BODY } },
          { kind: "refuse", taskId: "t1", choreName: "Mop" },
          record,
          { candidates: [record] },
        ],
      },
    ]);
  });

  it("keeps only the quoted words that are in the transcript it sent", async () => {
    reply(Response.json({ ...answer([record], "partial"), notUnderstood: ["a cozinha inteira", "MODELTEXT"] }));
    const result = await interpret("passei a cozinha inteira", "pt-BR", []);
    expect(result.kind === "ok" && result.interpretation.notUnderstood).toEqual(["a cozinha inteira"]);
  });

  it("posts the transcript and locale as JSON", async () => {
    const fetch = reply(Response.json(answer([create])));
    await interpret("regar", "pt-BR", []);
    expect(fetch.mock.calls[0]![0]).toBe("http://api.test/home/voice/interpret");
    expect(fetch.mock.calls[0]![1]?.method).toBe("POST");
    expect(JSON.parse(String(fetch.mock.calls[0]![1]?.body))).toEqual({ transcript: "regar", locale: "pt-BR", history: [] });
  });

  it.each([
    [400, "invalid"],
    [429, "limit"],
    [503, "unavailable"],
    [502, "failed"],
    [504, "failed"],
    [500, "error"],
  ])("maps %s to %s", async (status, kind) => {
    reply(Response.json({ error: "x" }, { status }));
    expect(await interpret("x", "en-US", [])).toEqual({ kind });
  });

  it("is an error for an unknown kind, and offline when the call throws", async () => {
    reply(Response.json(answer([{ ...task, kind: "delete_chore" }])));
    expect(await interpret("x", "en-US", [])).toEqual({ kind: "error" });
    reply(new TypeError("net"));
    expect(await interpret("x", "en-US", [])).toEqual({ kind: "offline" });
  });
});

describe("getVoiceAllowance", () => {
  beforeEach(() => {
    const data = new Map([[SESSION_KEY, JSON.stringify({ idToken: "id-1", refreshToken: "rt-1", expiresAt: Date.now() + 3600_000 })]]);
    vi.stubGlobal("localStorage", { getItem: (k: string) => data.get(k) ?? null, setItem: () => {}, removeItem: () => {} });
  });
  afterEach(() => vi.unstubAllGlobals());

  const reply = (response: Response | Error) => {
    const fn = vi.fn(async (_url: string, _init?: RequestInit) => {
      if (response instanceof Error) throw response;
      return response;
    });
    vi.stubGlobal("fetch", fn);
    return fn;
  };

  it("reads what is left today from GET /home/voice", async () => {
    const fetch = reply(Response.json({ remaining: 4, limit: 20 }));
    expect(await getVoiceAllowance()).toEqual({ kind: "ok", remaining: 4, limit: 20 });
    expect(fetch.mock.calls[0]![0]).toBe("http://api.test/home/voice");
    expect(new Headers(fetch.mock.calls[0]![1]?.headers).get("Authorization")).toBe("Bearer id-1");
  });

  it("reads none left", async () => {
    reply(Response.json({ remaining: 0, limit: 20 }));
    expect(await getVoiceAllowance()).toEqual({ kind: "ok", remaining: 0, limit: 20 });
  });

  it.each([
    ["remaining above limit", { remaining: 21, limit: 20 }],
    ["a negative remaining", { remaining: -1, limit: 20 }],
    ["a fractional remaining", { remaining: 1.5, limit: 20 }],
    ["a string remaining", { remaining: "4", limit: 20 }],
    ["a fractional limit", { remaining: 1, limit: 20.5 }],
    ["no limit", { remaining: 4 }],
    ["a list", []],
    ["null", null],
  ])("is an error for %s", async (_name, body) => {
    reply(Response.json(body));
    expect(await getVoiceAllowance()).toEqual({ kind: "error" });
  });

  it.each([
    [503, "unavailable"],
    [404, "error"],
    [500, "error"],
  ])("maps %s to %s", async (status, kind) => {
    reply(Response.json({ error: "x" }, { status }));
    expect(await getVoiceAllowance()).toEqual({ kind });
  });

  it("is offline when the call throws", async () => {
    reply(new TypeError("net"));
    expect(await getVoiceAllowance()).toEqual({ kind: "offline" });
  });

  it("is not-signed-in without a session", async () => {
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
    const fetch = reply(Response.json({ remaining: 4, limit: 20 }));
    expect(await getVoiceAllowance()).toEqual({ kind: "not-signed-in" });
    expect(fetch).not.toHaveBeenCalled();
  });
});
