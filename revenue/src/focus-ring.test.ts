// The check lives in Bedrock; importing it here runs it when only this app changes.
import "../../bedrock/src/focus-ring.test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const read = (file: string) => readFileSync(join(import.meta.dirname, file), "utf8");

// Without the rule, a control with no ring classes of its own (the skip link, a text link) gets the browser's ring.
it("gives every element the focus ring by default", () => {
  expect(read("index.css")).toMatch(/:focus-visible\s*\{\s*outline:\s*2px solid var\(--color-focus\);\s*outline-offset:\s*2px;/);
});

// A Bedrock List is overflow-hidden, which cuts the ring of the rows that bleed past it (revenue/CLAUDE.md).
it("opens every Bedrock List, so it does not clip its rows' ring", () => {
  const files = readdirSync(import.meta.dirname, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".tsx") && !f.endsWith(".test.tsx"));
  const lists = files.flatMap((f) => (read(f).match(/<List [^>]*className="[^"]*"/g) ?? []).map((tag) => `${f}: ${tag}`));
  expect(lists.length).toBeGreaterThan(10);
  expect(lists.filter((tag) => !tag.includes("overflow-visible"))).toEqual([]);
});
