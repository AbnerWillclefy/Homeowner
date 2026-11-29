import type { Chore } from "../../src/domains/chores/api/api";
import type { DayPlan, PlanTask } from "../../src/domains/dayplan/api/api";
import type { FakeCompletion, FakeState } from "./api";
import { initialState } from "./api";
import { FAKE_TODAY } from "./handlers/today";

export const RESIDENT_EMAIL = "resident@example.test";
export const SECOND_RESIDENT_EMAIL = "beto@example.test";

const CHORES: Chore[] = [
  { id: "chore-1", name: "Wash the dishes", category: "kitchen", demands: [], baseEffort: 2, importance: "normal", people: 1, intervalDays: 1, allowedWeekdays: [], buildsUp: false, responsibleResidentId: null },
  { id: "chore-2", name: "Mop the floors", category: "floors", demands: ["bending"], baseEffort: 3, importance: "normal", people: 1, intervalDays: 7, allowedWeekdays: [], buildsUp: true, responsibleResidentId: null },
  { id: "chore-3", name: "Take out the trash", category: "trash", demands: [], baseEffort: 1, importance: "essential", people: 1, intervalDays: 3, allowedWeekdays: [], buildsUp: false, responsibleResidentId: null },
];

const task = (id: string, chore: Chore, reason: string): PlanTask => ({
  id,
  choreId: chore.id,
  choreName: chore.name,
  windowStart: "2030-01-14",
  windowEnd: "2030-01-16",
  currentEffort: chore.baseEffort,
  baseEffort: chore.baseEffort,
  importance: chore.importance,
  people: chore.people,
  reason,
  category: chore.category,
});

/** A planned day: two Tasks for the Resident, one for another Resident and one nobody could take. */
function plannedDay(): DayPlan {
  const [dishes, mop, trash] = CHORES as [Chore, Chore, Chore];
  return {
    date: FAKE_TODAY,
    allocationTime: "07:00",
    planned: true,
    rejected: false,
    allocator: "template",
    energy: 8,
    mine: [task("task-1", dishes, "due"), task("task-2", mop, "due")],
    others: [{ residentId: "resident-2", tasks: [task("task-3", trash, "due")], done: [] }],
    pool: [task("task-4", trash, "no_energy_left")],
    doneToday: [],
    swaps: { incoming: [], outgoing: [] },
  };
}

/** A Resident who finished onboarding: a Home with three Chores, a full Profile and a planned day. */
export function signedInResident(): FakeState {
  return {
    ...initialState(),
    user: { id: "user-1", email: RESIDENT_EMAIL },
    onboardingStored: "done",
    home: { id: "home-1", name: "", timezone: "America/Sao_Paulo", allocationTime: "07:00" },
    profile: {
      baseline: { sunday: 4, monday: 8, tuesday: 8, wednesday: 14, thursday: 4, friday: 8, saturday: 14 },
      preferences: { kitchen: "like" },
      restrictions: ["bending"],
    },
    chores: structuredClone(CHORES),
    residents: [
      { id: "resident-1", you: true, name: "resident", photoUrl: null },
      { id: "resident-2", you: false, name: "Bruna Souza", photoUrl: null },
    ],
    // Checked in, so the Check-in dialog does not open over every spec (it opens by itself on an unchecked day).
    // A spec that needs the dashed pill or the dialog sets `uncheckedDay()` as `fakeState.checkIn`.
    checkIn: { date: FAKE_TODAY, checkedIn: true, level: "normal", restrictions: [] },
    dayPlan: plannedDay(),
  };
}

/**
 * The caller's last 30 days against FAKE_TODAY (2030-01-15, Home zone America/Sao_Paulo): two Completions today (one
 * with Bruna Souza), one yesterday, one on 2030-01-02, one on the first day of the window (2029-12-17), and one a day
 * outside it that is never shown. Out of order on purpose.
 */
export function thirtyDayHistory(): FakeCompletion[] {
  return [
    { id: "h5", choreName: "Old chore", category: "other", completedAt: "2029-12-16T14:00:00Z" },
    { id: "h2", choreName: "Vacuum the living room", category: "floors", completedAt: "2030-01-15T12:15:00Z", with: [{ id: "resident-2", name: "Bruna Souza" }] },
    { id: "h1", choreName: "Deep clean the shower", category: "bathroom", completedAt: "2030-01-15T12:02:00Z" },
    { id: "h3", choreName: "Clean the stove", category: "kitchen", completedAt: "2030-01-14T22:40:00Z" },
    { id: "h4", choreName: "Wash the dishes", category: "kitchen", completedAt: "2030-01-02T14:00:00Z" },
    { id: "h6", choreName: "Mop the floors", category: "floors", completedAt: "2029-12-17T14:00:00Z" },
  ];
}

/** A different Resident in another Home: Beto Bezerra, whose one Task is "Water the plants". */
export function secondResident(): FakeState {
  const state = signedInResident();
  const plants: Chore = { ...CHORES[0]!, id: "chore-4", name: "Water the plants", category: "outdoor" };
  state.user = { id: "user-2", email: SECOND_RESIDENT_EMAIL, displayName: "Beto Bezerra" };
  state.home = { id: "home-2", name: "", timezone: "America/Manaus", allocationTime: "06:30" };
  state.chores = [plants];
  state.residents = [{ id: "resident-3", you: true, name: "Beto Bezerra", photoUrl: null }];
  state.dayPlan = { ...plannedDay(), allocationTime: "06:30", mine: [task("task-5", plants, "due")], others: [], pool: [] };
  return state;
}

/** Gives the planned day an explanation written by `source`. Edits the state and returns it. */
export function withExplanation(state: FakeState, source: "llm" | "template", headline?: { "en-US": string; "pt-BR": string }): FakeState {
  state.dayPlan!.explanation = {
    source,
    headline: headline ?? { "en-US": "A light day for you", "pt-BR": "Um dia leve para você" },
    detail: { "en-US": "Two small Tasks, and the rest can wait.", "pt-BR": "Duas tarefas pequenas, o resto pode esperar." },
  };
  return state;
}

/** Bruna Souza (`resident-2`) offers her `task-3` for your `task-1`. Edits the state and returns it. */
export function withIncomingOffer(state: FakeState): FakeState {
  const plan = state.dayPlan!;
  plan.swaps.incoming.push({
    id: "swap-in-1",
    residentId: "resident-2",
    offered: plan.others[0]!.tasks[0]!,
    requested: plan.mine[0]!,
  });
  return state;
}

/** You offer your `task-2` to Bruna Souza (`resident-2`) for her `task-3`. Edits the state and returns it. */
export function withOutgoingOffer(state: FakeState): FakeState {
  const plan = state.dayPlan!;
  plan.swaps.outgoing.push({
    id: "swap-out-1",
    residentId: "resident-2",
    offered: plan.mine[1]!,
    requested: plan.others[0]!.tasks[0]!,
  });
  return state;
}
