import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

// In Tailwind 4 `outline-none` sets --tw-outline-style, which `outline-2` reads its style from: together on one
// element the focus ring is `none`. Web and Revenue import this file from their own suites, so their changes run it.
const cancelsRing = (line: string) =>
  /(^|[\s"'`])((focus|focus-visible):)?outline-none(?![\w-])/.test(line) && /(^|[\s"'`])focus-visible:outline-2(?![\w-])/.test(line);

it("the matcher sees the pair, and not a ring on ::after or a frame", () => {
  expect(cancelsRing('"outline-none focus-visible:outline-2"')).toBe(true);
  expect(cancelsRing('"focus:outline-none focus-visible:outline-2"')).toBe(true);
  expect(cancelsRing('"outline-none focus-visible:after:outline-2"')).toBe(false);
  expect(cancelsRing('"outline-none focus-within:outline-2"')).toBe(false);
});

it.each(["bedrock", "web", "revenue"])("no class string in %s/src cancels its own focus ring", (app) => {
  const root = join(import.meta.dirname, "../..", app, "src");
  const files = readdirSync(root, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f));
  expect(files.length).toBeGreaterThan(30);
  const offenders = files.flatMap((f) =>
    readFileSync(join(root, f), "utf8")
      .split("\n")
      .flatMap((line, i) => (cancelsRing(line) ? [`${f}:${i + 1}`] : [])),
  );
  expect(offenders).toEqual([]);
});
