/// <reference types="node" />
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";

const src = import.meta.dirname;

// "Today" is the Home's day, never one a screen keeps or takes from the device: go through homeToday(timeZone).
const ALLOWED: Record<string, string> = {
  "domains/dayplan/logic/markDone.ts": "homeToday and planTimePassed, the Home's clock",
  "domains/dayplan/logic/leftWrite.ts": "an instant: how long ago a write was left behind",
  "domains/residents/logic/completionTimeBounds.ts": "the latest instant a Completion may be moved to",
  "domains/dayplan/hooks/useDayPlan.ts": "instants: completedAt, and how long a held write may wait",
  "shared/undo/UndoProvider.tsx": "an instant: the time left until a held write's sendBy",
  "domains/auth/hooks/useAuth.ts": "an instant: when the token expires",
  "app/lazyWithReload.ts": "elapsed time between reloads, not a day",
  "domains/startchoice/logic/pendingStartChoice.ts": "instants: how old the unanswered start choice is",
};

it("only the listed files read the clock", () => {
  const files = readdirSync(src, { recursive: true, encoding: "utf8" })
    .map((f) => f.replaceAll("\\", "/"))
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f));
  expect(files).toContain("App.tsx");
  const reads = files.filter((f) => /new Date\(\)|Date\.now\(\)/.test(readFileSync(resolve(src, f), "utf8")));
  expect(reads.filter((f) => !(f in ALLOWED))).toEqual([]);
  expect(Object.keys(ALLOWED).filter((f) => !reads.includes(f)), "remove it from the list").toEqual([]);
});
