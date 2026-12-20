import type { Rank } from "../../../src/domains/ranks/api/api";
import type { DayPlan, OtherDone } from "../../../src/domains/dayplan/api/api";
import { json, signedIn, type FakeApi } from "../api";

/** A fixed day, so nothing here depends on the clock. */
export const FAKE_TODAY = "2030-01-15";

/** The instant the app's clock reads in specs that fix it (`page.clock.setFixedTime`): 10:30 on FAKE_TODAY in the Home's zone. */
export const FAKE_NOW = "2030-01-15T13:30:00Z";

/**
 * What Today reads as soon as it mounts: the Day Plan, the rank, the Streak and the weekly insight. With nothing in the state they answer a day nobody
 * has planned yet; a spec that needs more sets `state.dayPlan`. Both need a Home, like the API (404 without one).
 */
export function todayHandlers(api: FakeApi): void {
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

  // The caller's own Points and Tier. No Home is not a 404 here: Points follow the User (backend/internal/ranks/handler.go).
  api.on(
    "GET /me/rank",
    signedIn((_, state) => {
      const rank = state.rank ?? { points: 0, tier: "bronze", nextTier: "silver", toNextTier: 500, protectedUntil: null };
      return json(200, { date: state.home === null ? null : FAKE_TODAY, ...rank, seenTier: rank.seenTier ?? rank.tier });
    }),
  );

  api.on(
    "POST /me/rank/seen",
    signedIn((request, state) => {
      if (state.rank) state.rank = { ...state.rank, seenTier: (request.body as { tier: Rank["tier"] }).tier };
      return { status: 204 };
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

  // No insight unless the state holds one. Dismissing is idempotent and clears it, as the API does for the week's row.
  api.on("GET /home/insights/current", signedIn((_, state) => (state.home === null ? json(404, { error: "no home" }) : json(200, state.currentInsight ?? null))));
  api.on(
    "POST /home/insights/{weekStart}/dismiss",
    signedIn((request, state) => {
      if (state.currentInsight?.weekStart !== request.params.weekStart) return json(404, { error: "not_found" });
      state.currentInsight = null;
      return { status: 204 };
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
