/// <reference types="node" />
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";

const src = import.meta.dirname;

// The body grid lives in shared/grid.ts (BODY_GRID); a screen that spells the 12 columns out can drift from the artboards' 16px phone gap.
it("no file writes desktop:grid-cols-12 outside shared/grid.ts", () => {
  const files = readdirSync(src, { recursive: true, encoding: "utf8" })
    .map((f) => f.replaceAll("\\", "/"))
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && f !== "shared/grid.ts");
  expect(files).toContain("domains/pantry/PantryPage.tsx");
  expect(files.filter((f) => readFileSync(resolve(src, f), "utf8").includes("desktop:grid-cols-12"))).toEqual([]);
});
