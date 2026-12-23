/// <reference types="node" />
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";

const src = import.meta.dirname;

// "Today" is São Paulo's day, never one kept or taken from the device: go through saoPauloToday().
const ALLOWED: Record<string, string> = {
  "shared/month/month.ts": "saoPauloToday, São Paulo's day of the current instant",
  "shared/useNow.ts": "the ticking clock",
  "auth/AuthContext.tsx": "an instant: when the token expires",
};

it("only the listed files read the clock", () => {
  const files = readdirSync(src, { recursive: true, encoding: "utf8" })
    .map((f) => f.replaceAll("\\", "/"))
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f));
  expect(files).toContain("domains/pantry/PantryPage.tsx");
  const reads = files.filter((f) => /new Date\(\)|Date\.now\(\)/.test(readFileSync(resolve(src, f), "utf8")));
  expect(reads.filter((f) => !(f in ALLOWED))).toEqual([]);
  expect(Object.keys(ALLOWED).filter((f) => !reads.includes(f)), "remove it from the list").toEqual([]);
});
