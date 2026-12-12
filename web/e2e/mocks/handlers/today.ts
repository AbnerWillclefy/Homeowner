import type { CheckIn, Level } from "../../../src/domains/checkin/api/api";
import type { DayPlan, OtherDone } from "../../../src/domains/dayplan/api/api";
import { json, signedIn, type FakeApi } from "../api";

/** A fixed day, so nothing here depends on the clock. */
export const FAKE_TODAY = "2030-01-15";

/** The instant the app's clock reads in specs that fix it (`page.clock.setFixedTime`): 10:30 on FAKE_TODAY in the Home's zone. */
export const FAKE_NOW = "2030-01-15T13:30:00Z";

/**
 * What `GET /home/check-in` answers when a spec sets none: a Check-in already saved, so the Check-in dialog (which
 * opens by itself on an unchecked day) does not cover every screen. A spec about an unchecked day sets
 * `fakeState.checkIn` to `uncheckedDay()`.
 */
const CHECKED_IN: CheckIn = { date: FAKE_TODAY, checkedIn: true, level: "normal", restrictions: [] };

/** A day with no Check-in yet: the hero card asks the Energy question and the dialog opens on launch. */
export function uncheckedDay(date: string = FAKE_TODAY): CheckIn {
  return { date, checkedIn: false, level: null, restrictions: [] };
}

/** The Energy the fake plans for each level, so a spec can tell a saved Check-in from the one it replaced. */
const ENERGY_OF_LEVEL: Record<Level, number> = { drained: 0, low: 4, normal: 9, energized: 14 };

// Type-only imports from the app: a value import pulls in its config, which reads `import.meta.env` that Node lacks.
const isLevel = (value: unknown): value is Level => typeof value === "string" && Object.hasOwn(ENERGY_OF_LEVEL, value);

/**
 * What Today reads as soon as it mounts: the Check-in, the Day Plan and the Streak. With nothing in the state they
 * answer a checked-in day nobody has planned yet; a spec that needs more sets `state.checkIn` or `state.dayPlan`. Both need a
 * Home, like the API (404 without one).
 */
export function todayHandlers(api: FakeApi): void {
  api.on(
    "GET /home/check-in",
    signedIn((_, state) => {
      if (state.home === null) return json(404, { error: "no home" });
      return json(200, state.checkIn ?? CHECKED_IN);
    }),
  );

  // A saved Check-in replaces today's, and the planned day is made again for the level: the next read of the Day
  // Plan carries the Energy of that level (the real API plans the Resident again).
  api.on(
    "PUT /home/check-in",
    signedIn((request, state) => {
      if (state.home === null) return json(404, { error: "no home" });
      const body = typeof request.body === "object" && request.body !== null ? (request.body as Record<string, unknown>) : {};
      const level = body["level"];
      if (!isLevel(level)) return json(400, { error: "invalid" });
      const restrictions = Array.isArray(body["restrictions"]) ? body["restrictions"].filter((id): id is string => typeof id === "string") : [];
      state.checkIn = { date: FAKE_TODAY, checkedIn: true, level, restrictions };
      if (state.dayPlan) state.dayPlan = { ...state.dayPlan, energy: ENERGY_OF_LEVEL[level] };
      return json(200, state.checkIn);
    }),
  );

  api.on(
    "GET /home/day-plan",
    signedIn((_, state) => {
      if (state.home === null) return json(404, { error: "no home" });
      const unplanned: DayPlan = {
        date: FAKE_TODAY,
        allocationTime: state.home.allocationTime,
        planned: false,
        rejected: false,
        allocator: "",
        energy: null,
        mine: [],
        others: [],
        pool: [],
        doneToday: [],
      };
      return json(200, state.dayPlan ?? unplanned);
    }),
  );

  api.on(
    "GET /home/streak",
    signedIn((_, state) => {
      if (state.home === null) return json(404, { error: "no home" });
      const todayGrew = state.streakTodayGrew ?? false;
      const week = state.streakWeek ?? Array.from({ length: 7 }, (_, i) => ({ date: dayOffset(i - 6), state: i < 6 ? "paused" : todayGrew ? "grew" : "open" }));
      return json(200, { current: state.streak ?? 0, todayGrew, week });
    }),
  );

  // Here and not in the opt-in `voiceHandlers`: `signedInHandlers` includes this one, and an unmocked path answers 501.
  api.on("GET /home/voice", signedIn((_, state) => (state.home === null ? json(404, { error: "no home" }) : json(200, { remaining: state.voiceRemaining ?? 20, limit: 20 }))));

  // Record a Completion for any Resident (backend/internal/dayplan/handler_actions.go, `Record`), here for the same reason.
  // It checks the body as the API does, answers 409 `already_recorded` when the plan already shows the Chore done, and
  // moves the Chore's open Task to the done list of each Resident named, `with` holding the others.
  api.on(
    "POST /home/chores/{id}/completions",
    signedIn((request, state) => {
      const chore = state.chores.find((c) => c.id === request.params.id);
      if (state.home === null || !chore) return json(404, { error: "chore not found" });
      const body = (typeof request.body === "object" && request.body !== null ? request.body : {}) as { on?: unknown; residentIds?: unknown };
      if (typeof body.on !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(body.on)) return json(400, { error: "invalid_on" });
      const ids = Array.isArray(body.residentIds) ? body.residentIds.filter((id): id is string => typeof id === "string") : [];
      if (ids.length === 0 || new Set(ids).size !== ids.length || ids.length < chore.people) return json(400, { error: "wrong_resident_count" });
      const everyone = state.residents ?? [{ id: "resident-1", you: true, name: "", photoUrl: null }];
      if (!ids.every((id) => everyone.some((r) => r.id === id))) return json(400, { error: "not_a_resident" });
      const plan = state.dayPlan;
      const doneAlready = plan && [...plan.doneToday, ...plan.others.flatMap((o) => o.done)].some((d) => d.choreName === chore.name);
      if (doneAlready) return json(409, { error: "already_recorded" });
      if (plan) {
        // Others first: the sample plan lists one Chore in both another Resident's Tasks and the pool, and the Task the Sheet shows is theirs.
        const lists = [...plan.others.map((o) => o.tasks), plan.mine, plan.pool];
        const open = lists.flatMap((list) => list).find((t) => t.choreId === chore.id);
        for (const list of lists) list.splice(0, list.length, ...list.filter((t) => t.choreId !== chore.id));
        const id = open?.id ?? `task-${chore.id}`;
        for (const residentId of ids) {
          const done: OtherDone = { id, choreName: chore.name, completedAt: FAKE_NOW, category: chore.category, with: ids.filter((other) => other !== residentId) };
          if (everyone.find((r) => r.id === residentId)?.you) plan.doneToday.push(done);
          else {
            const theirs = plan.others.find((o) => o.residentId === residentId);
            if (theirs) theirs.done.push(done);
            else plan.others.push({ residentId, tasks: [], done: [done] });
          }
        }
      }
      return json(201, { completionId: `completion-${chore.id}` });
    }),
  );
}

/** FAKE_TODAY moved by whole days, as YYYY-MM-DD. */
function dayOffset(days: number): string {
  const d = new Date(`${FAKE_TODAY}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
