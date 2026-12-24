import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SESSION_KEY } from "../../auth/logic/session";
import {
  completeTask,
  getDayPlan,
  planMyDay,
  recordCompletion,
  refuseTask,
  takeTask,
} from "./api";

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

const TASK = {
  id: "t1",
  choreId: "c1",
  choreName: "Wash dishes",
  windowStart: "2026-10-11",
  windowEnd: "2026-10-12",
  currentEffort: 3,
  baseEffort: 2,
  people: 1,
  importance: "normal",
};

const PLAN = {
  date: "2026-10-11",
  allocationTime: "07:00",
  planned: true,
  rejected: false,
  allocator: "baseline",
  energy: 5,
  mine: [{ ...TASK, reason: "fits_energy" }],
  others: [{ residentId: "r2", tasks: [{ ...TASK, id: "t2", reason: "deadline_today" }], done: [] }],
  pool: [{ ...TASK, id: "t3", reason: "no_energy_left" }],
  doneToday: [],
};

beforeEach(() => stubStorage(true));
afterEach(() => vi.unstubAllGlobals());

describe("getDayPlan", () => {
  it("returns today's Day Plan from GET /home/day-plan", async () => {
    const fetch = stubFetch(Response.json(PLAN));
    expect(await getDayPlan()).toEqual({ kind: "ok", plan: PLAN });
    expect(fetch.mock.calls[0]![0]).toBe("http://api.test/home/day-plan");
    expect(new Headers(fetch.mock.calls[0]![1]?.headers).get("Authorization")).toBe("Bearer id-1");
  });

  it("reads a day not planned yet: null energy, no reasons, empty lists", async () => {
    const body = {
      date: "2026-10-11",
      allocationTime: "07:00",
      planned: false,
      rejected: false,
      allocator: "",
      energy: null,
      mine: [],
      others: [],
      pool: [{ ...TASK }],
      doneToday: [],
    };
    stubFetch(Response.json(body));
    expect(await getDayPlan()).toEqual({ kind: "ok", plan: body });
  });

  const EXPLANATION = {
    source: "llm",
    headline: { "en-US": "A light day", "pt-BR": "Um dia leve" },
    detail: { "en-US": "Rest is the plan.", "pt-BR": "Descansar é o plano." },
  };

  it("keeps the explanation the API sends, with headline and detail in both languages", async () => {
    stubFetch(Response.json({ ...PLAN, explanation: { ...EXPLANATION, text: { "en-US": "old", "pt-BR": "velho" } } }));
    const result = await getDayPlan();
    expect(result.kind === "ok" && result.plan.explanation).toEqual(EXPLANATION);
  });

  it.each([
    ["null", null],
    ["a string", "A light day."],
    ["only the old text field", { source: "llm", text: { "en-US": "a", "pt-BR": "b" } }],
    ["an unknown source", { ...EXPLANATION, source: "robot" }],
    ["a missing headline", { source: "template", detail: EXPLANATION.detail }],
    ["a missing detail", { source: "template", headline: EXPLANATION.headline }],
    ["a missing headline language", { ...EXPLANATION, headline: { "en-US": "a" } }],
    ["a missing detail language", { ...EXPLANATION, detail: { "pt-BR": "a" } }],
    ["a blank headline", { ...EXPLANATION, headline: { "en-US": "a", "pt-BR": "  " } }],
    ["a blank detail", { ...EXPLANATION, detail: { "en-US": "", "pt-BR": "b" } }],
    ["a headline that is not a string", { ...EXPLANATION, headline: { "en-US": "a", "pt-BR": 3 } }],
  ])("reads %s as no explanation and still reads the plan", async (_name, explanation) => {
    stubFetch(Response.json({ ...PLAN, explanation }));
    const result = await getDayPlan();
    expect(result.kind).toBe("ok");
    expect(result.kind === "ok" && "explanation" in result.plan).toBe(false);
  });

  it("treats lists the API sends as null as empty", async () => {
    stubFetch(Response.json({ ...PLAN, mine: null, others: null, pool: null }));
    const result = await getDayPlan();
    expect(result.kind === "ok" && [result.plan.mine, result.plan.others, result.plan.pool]).toEqual([[], [], []]);
  });

  it("reads what another Resident completed today, and an absent or odd done as empty", async () => {
    const entry = { id: "d1", choreName: "Aspirar a sala", category: "floors", completedAt: "2026-10-11T11:40:00Z", with: ["r3"] };
    const bare = { id: "d2", choreName: "Lavar a louça", completedAt: "2026-10-11T12:00:00Z" };
    const tasks = PLAN.others[0]!.tasks;
    stubFetch(
      Response.json({
        ...PLAN,
        others: [
          { residentId: "r2", tasks, done: [entry, bare, { id: 1 }, null] },
          { residentId: "r3", tasks },
          { residentId: "r4", tasks, done: "x" },
        ],
      }),
    );
    const result = await getDayPlan();
    expect(result.kind === "ok" && result.plan.others.map((o) => o.done)).toEqual([[entry, { ...bare, with: [] }], [], []]);
  });

  it("keeps a Task's Category when the API sends one", async () => {
    stubFetch(Response.json({ ...PLAN, mine: [{ ...TASK, category: "kitchen" }] }));
    const result = await getDayPlan();
    expect(result.kind === "ok" && result.plan.mine[0]?.category).toBe("kitchen");
  });

  it("keeps a Category id the app does not know, for the card to render neutral", async () => {
    stubFetch(Response.json({ ...PLAN, pool: [{ ...TASK, category: "garage" }] }));
    const result = await getDayPlan();
    expect(result.kind === "ok" && result.plan.pool[0]?.category).toBe("garage");
  });

  it("reads a Task without a Category (an older API during a deploy) instead of failing the plan", async () => {
    stubFetch(Response.json(PLAN));
    const result = await getDayPlan();
    expect(result.kind).toBe("ok");
    expect(result.kind === "ok" && "category" in result.plan.mine[0]!).toBe(false);
  });

  it.each([42, null, true, ["kitchen"]])("drops a non-string Category (%j) and still reads the plan", async (category) => {
    stubFetch(
      Response.json({ ...PLAN, mine: [{ ...TASK, category }], others: [{ residentId: "r2", tasks: [{ ...TASK, category }] }] }),
    );
    const result = await getDayPlan();
    expect(result.kind).toBe("ok");
    expect(result.kind === "ok" && "category" in result.plan.mine[0]!).toBe(false);
    expect(result.kind === "ok" && result.plan.mine[0]?.choreName).toBe("Wash dishes");
    expect(result.kind === "ok" && "category" in result.plan.others[0]!.tasks[0]!).toBe(false);
  });

  it("keeps an energy of 0 (no Baseline) and a rejected plan", async () => {
    stubFetch(Response.json({ ...PLAN, energy: 0, rejected: true, planned: false }));
    const result = await getDayPlan();
    expect(result.kind === "ok" && result.plan.energy).toBe(0);
    expect(result.kind === "ok" && result.plan.rejected).toBe(true);
  });

  it.each([
    ["task", "task"],
    ["rescue", "rescue"],
    ["an unknown value", undefined],
  ])("reads refused as %s", async (sent, read) => {
    stubFetch(Response.json({ ...PLAN, refused: sent }));
    const result = await getDayPlan();
    expect(result.kind === "ok" && result.plan.refused).toBe(read);
  });

  it("is an error for a body it cannot read", async () => {
    stubFetch(Response.json({ ...PLAN, mine: [{ id: "t1" }] }));
    expect(await getDayPlan()).toEqual({ kind: "error" });
    stubFetch(Response.json({ ...PLAN, energy: "high" }));
    expect(await getDayPlan()).toEqual({ kind: "error" });
    stubFetch(Response.json("nope"));
    expect(await getDayPlan()).toEqual({ kind: "error" });
  });

  it("is an error for a server failure", async () => {
    stubFetch(new Response("", { status: 500 }));
    expect(await getDayPlan()).toEqual({ kind: "error" });
  });

  it("is none when the User has no Home (404)", async () => {
    stubFetch(new Response("", { status: 404 }));
    expect(await getDayPlan()).toEqual({ kind: "none" });
  });

  it("is not signed in without a session", async () => {
    stubStorage(false);
    stubFetch(Response.json(PLAN));
    expect(await getDayPlan()).toEqual({ kind: "not-signed-in" });
  });

  it("is offline when the request cannot be made", async () => {
    stubFetch(new TypeError("Failed to fetch"));
    expect(await getDayPlan()).toEqual({ kind: "offline" });
  });
});

const DONE = {
  id: "t9",
  choreName: "Take out trash",
  completedAt: "2026-10-11T14:30:00Z",
  with: [] as string[],
};

describe("doneToday and an old API's committed", () => {
  it("reads doneToday entries", async () => {
    const plan = { ...PLAN, doneToday: [DONE] };
    stubFetch(Response.json(plan));
    expect(await getDayPlan()).toEqual({ kind: "ok", plan });
  });

  it("accepts a body that still carries committed, of any type, and leaves it out", async () => {
    stubFetch(Response.json({ ...PLAN, mine: [{ ...PLAN.mine[0], committed: true }], pool: [{ ...PLAN.pool[0], committed: "yes" }] }));
    const result = await getDayPlan();
    expect(result).toEqual({ kind: "ok", plan: PLAN });
    expect(result.kind === "ok" && "committed" in result.plan.mine[0]!).toBe(false);
  });

  it("does not read fallbackReason: an old API's field is left out", async () => {
    stubFetch(Response.json({ ...PLAN, fallbackReason: "no_checkin" }));
    const result = await getDayPlan();
    expect(result).toEqual({ kind: "ok", plan: PLAN });
    expect(result.kind === "ok" && "fallbackReason" in result.plan).toBe(false);
  });

  it("reads a null or missing doneToday as empty", async () => {
    stubFetch(Response.json({ ...PLAN, doneToday: null }));
    const a = await getDayPlan();
    expect(a.kind === "ok" && a.plan.doneToday).toEqual([]);
    const { doneToday: _unused, ...without } = PLAN;
    stubFetch(Response.json(without));
    const b = await getDayPlan();
    expect(b.kind === "ok" && b.plan.doneToday).toEqual([]);
  });

  it("is an error for a malformed doneToday entry", async () => {
    stubFetch(Response.json({ ...PLAN, doneToday: [DONE, { id: "t8" }] }));
    expect(await getDayPlan()).toEqual({ kind: "error" });
    stubFetch(Response.json({ ...PLAN, doneToday: "none" }));
    expect(await getDayPlan()).toEqual({ kind: "error" });
  });
});

describe("a Task's responsibleResidentId", () => {
  const planWith = (extra: object) => Response.json({ ...PLAN, pool: [{ ...TASK, ...extra }] });
  const poolTask = async () => {
    const result = await getDayPlan();
    return result.kind === "ok" ? result.plan.pool[0] : undefined;
  };

  it("keeps a Resident id", async () => {
    stubFetch(planWith({ responsibleResidentId: "r1" }));
    expect((await poolTask())?.responsibleResidentId).toBe("r1");
  });

  it("leaves it out for null, absent or a wrong type, without failing the plan", async () => {
    for (const extra of [{ responsibleResidentId: null }, {}, { responsibleResidentId: 4 }]) {
      stubFetch(planWith(extra));
      const task = await poolTask();
      expect(task?.choreName).toBe("Wash dishes");
      expect(task?.responsibleResidentId).toBeUndefined();
    }
  });
});

describe("a Task's lastDone", () => {
  const planWith = (extra: object) => Response.json({ ...PLAN, mine: [{ ...TASK, ...extra }] });
  const mineTask = async () => {
    const result = await getDayPlan();
    return result.kind === "ok" ? result.plan.mine[0] : undefined;
  };

  it("keeps a date and Resident ids, an empty list included", async () => {
    for (const residentIds of [["r1", "r2"], []]) {
      stubFetch(planWith({ lastDone: { date: "2030-01-14", residentIds } }));
      expect((await mineTask())?.lastDone).toEqual({ date: "2030-01-14", residentIds });
    }
  });

  it.each([
    ["null", { lastDone: null }],
    ["absent", {}],
    ["a string", { lastDone: "2030-01-14" }],
    ["a date that is not YYYY-MM-DD", { lastDone: { date: "yesterday", residentIds: [] } }],
    ["a datetime", { lastDone: { date: "2030-01-14T10:00:00Z", residentIds: [] } }],
    ["no residentIds", { lastDone: { date: "2030-01-14" } }],
    ["residentIds that are not all strings", { lastDone: { date: "2030-01-14", residentIds: ["r1", 2] } }],
  ])("leaves it out for %s, without failing the plan", async (_name, extra) => {
    stubFetch(planWith(extra));
    const task = await mineTask();
    expect(task?.choreName).toBe("Wash dishes");
    expect(task && "lastDone" in task).toBe(false);
  });
});

describe("doneToday with and category", () => {
  const read = async (entry: unknown) => {
    stubFetch(Response.json({ ...PLAN, doneToday: [entry] }));
    return getDayPlan();
  };
  const { with: _with, ...WITHOUT } = DONE;

  it("keeps a well formed with and category", async () => {
    const entry = { ...DONE, with: ["r2"], category: "kitchen" };
    expect(await read(entry)).toEqual({ kind: "ok", plan: { ...PLAN, doneToday: [entry] } });
  });

  it("reads a missing with (an older API) as empty", async () => {
    expect(await read(WITHOUT)).toEqual({ kind: "ok", plan: { ...PLAN, doneToday: [DONE] } });
  });

  it.each([null, "r2", [1], ["r2", 1], {}])("reads with %j as empty, not as an error", async (bad) => {
    expect(await read({ ...DONE, with: bad })).toEqual({ kind: "ok", plan: { ...PLAN, doneToday: [DONE] } });
  });

  it("leaves a missing or odd category out", async () => {
    for (const category of [undefined, null, 3]) {
      const result = await read({ ...DONE, category });
      expect(result.kind === "ok" && "category" in result.plan.doneToday[0]!).toBe(false);
    }
  });
});

describe("two-person fields", () => {
  it("reads suggestTwoPerson and with on a Task", async () => {
    const plan = { ...PLAN, mine: [{ ...TASK, people: 2, suggestTwoPerson: true, with: ["r2"] }] };
    stubFetch(Response.json(plan));
    expect(await getDayPlan()).toEqual({ kind: "ok", plan });
  });

  it("leaves them out when the API does not send them, which reads as false and no partner", async () => {
    stubFetch(Response.json(PLAN));
    const result = await getDayPlan();
    const task = result.kind === "ok" ? result.plan.mine[0]! : undefined;
    expect(task).toBeDefined();
    expect(task && "suggestTwoPerson" in task).toBe(false);
    expect(task && "with" in task).toBe(false);
  });

  it("is lenient with odd values and never errors the plan", async () => {
    stubFetch(Response.json({ ...PLAN, mine: [{ ...TASK, suggestTwoPerson: "yes", with: [1, "r2", null] }] }));
    const result = await getDayPlan();
    const task = result.kind === "ok" ? result.plan.mine[0]! : undefined;
    expect(task && "suggestTwoPerson" in task).toBe(false);
    expect(task?.with).toEqual(["r2"]);
    stubFetch(Response.json({ ...PLAN, mine: [{ ...TASK, with: "r2" }] }));
    expect((await getDayPlan()).kind).toBe("ok");
  });
});

describe.each([
  ["refuseTask", (options?: { keepalive?: boolean }) => refuseTask("t1", options)],
  ["completeTask", (options?: { keepalive?: boolean }) => completeTask("t1", options)],
])("%s keepalive", (_name, call) => {
  it("asks fetch to keep the request alive only when told to", async () => {
    const fetch = stubFetch(Response.json(PLAN));
    await call({ keepalive: true });
    await call();
    expect(fetch.mock.calls[0]![1]?.keepalive).toBe(true);
    expect(fetch.mock.calls[1]![1]?.keepalive).toBeUndefined();
  });
});

describe.each([
  ["refuseTask", () => refuseTask("t 1/x"), "/home/tasks/t%201%2Fx/refuse"],
  ["takeTask", () => takeTask("t 1/x"), "/home/tasks/t%201%2Fx/take"],
  ["completeTask", () => completeTask("t 1/x"), "/home/tasks/t%201%2Fx/complete"],
])("%s", (_name, call, path) => {
  it("posts to the route with no body and returns the Day Plan", async () => {
    const fetch = stubFetch(Response.json(PLAN));
    expect(await call()).toEqual({ kind: "ok", plan: PLAN });
    expect(fetch.mock.calls[0]![0]).toBe(`http://api.test${path}`);
    expect(fetch.mock.calls[0]![1]?.method).toBe("POST");
    expect(fetch.mock.calls[0]![1]?.body).toBeUndefined();
  });

  it("is a conflict with the API's code on 409", async () => {
    stubFetch(Response.json({ error: "not_in_pool" }, { status: 409 }));
    expect(await call()).toEqual({ kind: "conflict", code: "not_in_pool" });
  });

  it("is a conflict with code unknown when the 409 body is unreadable", async () => {
    stubFetch(new Response("<html>", { status: 409 }));
    expect(await call()).toEqual({ kind: "conflict", code: "unknown" });
  });

  it("is none on 404, error on 500 or a bad body", async () => {
    stubFetch(new Response("", { status: 404 }));
    expect(await call()).toEqual({ kind: "none" });
    stubFetch(new Response("", { status: 500 }));
    expect(await call()).toEqual({ kind: "error" });
    stubFetch(Response.json({ nope: 1 }));
    expect(await call()).toEqual({ kind: "error" });
  });

  it("is offline when the request fails, and not signed in without a session", async () => {
    stubFetch(new TypeError("Failed to fetch"));
    expect(await call()).toEqual({ kind: "offline" });
    stubStorage(false);
    const fetch = stubFetch(Response.json(PLAN));
    expect(await call()).toEqual({ kind: "not-signed-in" });
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("a 404", () => {
  it.each([
    ["swap_not_found, a code of the removed Swap routes", () => Response.json({ error: "swap_not_found" }, { status: 404 })],
    ["another code", () => Response.json({ error: "no home" }, { status: 404 })],
    ["no body", () => new Response("", { status: 404 })],
    ["an unreadable body", () => new Response("<html>", { status: 404 })],
  ])("is none with %s", async (_name, reply) => {
    stubFetch(reply());
    expect(await takeTask("t1")).toEqual({ kind: "none" });
  });

});

describe("planMyDay", () => {
  it("posts to /home/day-plan/me with no body and returns the Day Plan", async () => {
    const fetch = stubFetch(Response.json(PLAN));
    expect(await planMyDay()).toEqual({ kind: "ok", plan: PLAN });
    expect(fetch.mock.calls[0]![0]).toBe("http://api.test/home/day-plan/me");
    expect(fetch.mock.calls[0]![1]?.method).toBe("POST");
    expect(fetch.mock.calls[0]![1]?.body).toBeUndefined();
    expect(new Headers(fetch.mock.calls[0]![1]?.headers).get("Authorization")).toBe("Bearer id-1");
  });

  it("keeps an energy of 0 so the app can say why nothing was given", async () => {
    stubFetch(Response.json({ ...PLAN, energy: 0, mine: [] }));
    const result = await planMyDay();
    expect(result.kind === "ok" && result.plan.energy).toBe(0);
  });

  it("is none when the User has no Home (404)", async () => {
    stubFetch(new Response("", { status: 404 }));
    expect(await planMyDay()).toEqual({ kind: "none" });
  });

  it("is an error for a server failure or a body it cannot read", async () => {
    stubFetch(new Response("", { status: 500 }));
    expect(await planMyDay()).toEqual({ kind: "error" });
    stubFetch(Response.json({ ...PLAN, planned: "yes" }));
    expect(await planMyDay()).toEqual({ kind: "error" });
  });

  it("is not signed in without a session", async () => {
    stubStorage(false);
    const fetch = stubFetch(Response.json(PLAN));
    expect(await planMyDay()).toEqual({ kind: "not-signed-in" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("is offline when the request cannot be made", async () => {
    stubFetch(new TypeError("Failed to fetch"));
    expect(await planMyDay()).toEqual({ kind: "offline" });
  });
});

describe("recordCompletion", () => {
  const BODY = { on: "2026-10-11", residentIds: ["r1", "r2"] };
  const reply = (status: number, error: string) => stubFetch(Response.json({ error }, { status }));

  it("posts the day and the Residents to the Chore's completions and reads the id", async () => {
    const fetch = stubFetch(Response.json({ completionId: "k1" }, { status: 201 }));
    expect(await recordCompletion("c 1", BODY)).toEqual({ kind: "ok", completionId: "k1" });
    expect(fetch.mock.calls[0]![0]).toBe("http://api.test/home/chores/c%201/completions");
    expect(fetch.mock.calls[0]![1]?.method).toBe("POST");
    expect(JSON.parse(String(fetch.mock.calls[0]![1]?.body))).toEqual(BODY);
  });

  it.each(["already_recorded", "before_last_completion", "already_done"])("is a conflict for 409 %s", async (code) => {
    reply(409, code);
    expect(await recordCompletion("c1", BODY)).toEqual({ kind: "conflict", code });
  });

  it.each(["invalid_on", "in_future", "too_old", "wrong_resident_count", "not_a_resident"])("is invalid for 400 %s", async (code) => {
    reply(400, code);
    expect(await recordCompletion("c1", BODY)).toEqual({ kind: "invalid", code });
  });

  it("is none for a 404 and an error for a code it does not know", async () => {
    reply(404, "chore not found");
    expect(await recordCompletion("c1", BODY)).toEqual({ kind: "none" });
    reply(409, "something_new");
    expect(await recordCompletion("c1", BODY)).toEqual({ kind: "error" });
    reply(400, "something_new");
    expect(await recordCompletion("c1", BODY)).toEqual({ kind: "error" });
    reply(500, "boom");
    expect(await recordCompletion("c1", BODY)).toEqual({ kind: "error" });
  });

  it("is an error for a 201 without a completion id, or one that is not JSON", async () => {
    stubFetch(Response.json({}, { status: 201 }));
    expect(await recordCompletion("c1", BODY)).toEqual({ kind: "error" });
    stubFetch(Response.json({ completionId: 7 }, { status: 201 }));
    expect(await recordCompletion("c1", BODY)).toEqual({ kind: "error" });
    stubFetch(new Response("<html>", { status: 201 }));
    expect(await recordCompletion("c1", BODY)).toEqual({ kind: "error" });
  });

  it("is offline when the request cannot be made, and not-signed-in without a session", async () => {
    stubFetch(new TypeError("network"));
    expect(await recordCompletion("c1", BODY)).toEqual({ kind: "offline" });
    stubStorage(false);
    stubFetch(Response.json({ completionId: "k1" }, { status: 201 }));
    expect(await recordCompletion("c1", BODY)).toEqual({ kind: "not-signed-in" });
  });
});
