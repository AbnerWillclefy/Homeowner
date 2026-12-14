import type { ChoreWire } from "../../../src/domains/chores/api/api";
import { json, signedIn, type FakeApi } from "../api";

const chore = (name: string): ChoreWire => ({
  name,
  category: "outdoor",
  demands: [],
  baseEffort: 2,
  importance: "normal",
  people: 1,
  intervalDays: 7,
  allowedWeekdays: [],
  buildsUp: false,
});

const create = (name: string) => ({
  kind: "create_chore",
  choreName: name,
  request: { method: "POST", path: "/home/chores", body: chore(name) },
});

const task = (id: string, name: string, kind = "accept", openedOn?: string) => ({
  kind,
  taskId: id,
  choreName: name,
  ...(openedOn && { openedOn }),
  request: { method: "POST", path: `/home/tasks/${id}/${kind}` },
});

/** A Completion to record, as the API answers it: `people` has one array of Resident ids per person. */
const record = (choreId: string, name: string, on: string, people: string[][], extra: { heldBy?: string[]; alreadyRecorded?: boolean } = {}) => ({
  kind: "record",
  choreId,
  choreName: name,
  on,
  people,
  ...extra,
});
const TODAY = "2030-01-15";
const YESTERDAY = "2030-01-14";
const DAY_BEFORE = "2030-01-13";

/**
 * `POST /home/voice/interpret`, answering by the words of the transcript: "nothing" is nothing understood, "many" is
 * too many, "unavailable" is 503, "limit" is 429, "slow" is 504, "laundry" is one action with two candidates, "three"
 * is three Task accepts, "last" is the last command of the day (`remaining: 0`) and "few" leaves 2; "yesterday" records
 * the dishes the day before today, and "day before" the day before that; "add" answers the last earlier turn's actions
 * as the request sent them (so the Resident's removals show) plus one new Chore; "who" records the dishes with the
 * person still to pick between the two Residents; "recorded" is the dishes to record and the trash already recorded;
 * "stranger" records for a Resident the Home does not hold; "partial" is the dishes to record and a part not understood, quoted as `notUnderstood` with words its own transcript contains ("partial");
 * anything else proposes creating two Chores, "Water the plants" and "Sweep the porch". Like the real endpoint it
 * changes nothing itself, and `POST /home/chores/{id}/completions` records one (409 `already_recorded` for the trash). Not part of `signedInHandlers`: a spec opts in with `fakeApi.use(voiceHandlers)`.
 */
export function voiceHandlers(api: FakeApi): void {
  api.on(
    "POST /home/voice/interpret",
    signedIn((request) => {
      const body = request.body as { transcript?: unknown; history?: { actions: unknown[] }[] } | null;
      const transcript = String(body?.transcript ?? "");
      if (transcript.includes("unavailable")) return json(503, { error: "unavailable" });
      if (transcript.includes("limit")) return json(429, { error: "voice_daily_limit" });
      if (transcript.includes("slow")) return json(504, { error: "timeout" });
      if (transcript.includes("laundry")) {
        const candidates = [task("task-a", "Laundry", "accept", TODAY), task("task-b", "Laundry", "take", DAY_BEFORE)];
        return json(200, { status: "ok", actions: [{ candidates }], remaining: 9 });
      }
      if (transcript.includes("three")) {
        const actions = [task("task-a", "Laundry"), task("task-b", "Dishes"), task("task-c", "Trash")];
        return json(200, { status: "ok", actions, remaining: 9 });
      }
      if (transcript.includes("last")) return json(200, { status: "ok", actions: [create("Water the plants")], remaining: 0 });
      if (transcript.includes("few")) return json(200, { status: "ok", actions: [create("Water the plants")], remaining: 2 });
      if (transcript.includes("day before")) return json(200, { status: "ok", actions: [record("chore-1", "Wash the dishes", DAY_BEFORE, [["resident-1"]])], remaining: 8 });
      if (transcript.includes("yesterday")) return json(200, { status: "ok", actions: [record("chore-1", "Wash the dishes", YESTERDAY, [["resident-1"]])], remaining: 8 });
      if (transcript.includes("add")) return json(200, { status: "ok", actions: [...(body?.history?.at(-1)?.actions ?? []), create("Sweep the porch")], remaining: 8 });
      if (transcript.includes("who")) return json(200, { status: "ok", actions: [record("chore-1", "Wash the dishes", TODAY, [["resident-1", "resident-2"]])], remaining: 8 });
      if (transcript.includes("recorded")) {
        const actions = [record("chore-1", "Wash the dishes", TODAY, [["resident-1"]]), record("chore-3", "Take out the trash", YESTERDAY, [["resident-1"]], { alreadyRecorded: true })];
        return json(200, { status: "ok", actions, remaining: 8 });
      }
      if (transcript.includes("stranger")) return json(200, { status: "ok", actions: [record("chore-1", "Wash the dishes", TODAY, [["resident-9"]])], remaining: 8 });
      if (transcript.includes("partial")) return json(200, { status: "partial", actions: [record("chore-1", "Wash the dishes", TODAY, [["resident-1"]])], notUnderstood: ["partial"], remaining: 8 });
      if (transcript.includes("nothing")) return json(200, { status: "nothing_understood", actions: [], remaining: 9 });
      if (transcript.includes("many")) return json(200, { status: "too_many", actions: [], remaining: 9 });
      return json(200, { status: "ok", actions: [create("Water the plants"), create("Sweep the porch")], remaining: 9 });
    }),
  );

  api.on(
    "POST /home/chores/{id}/completions",
    signedIn((request) => (request.params.id === "chore-3" ? json(409, { error: "already_recorded" }) : json(201, { completionId: "completion-1" }))),
  );
}
