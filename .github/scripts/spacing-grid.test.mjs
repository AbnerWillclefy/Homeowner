import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { addedLines, errorsFor, offGrid, unwrappable } from "./spacing-grid.mjs";

const cls = (c) => `<div className="flex ${c} items-center">`;

test("offGrid flags odd, fractional and non-multiple px steps", () => {
  const bad = ["gap-3", "p-5", "mt-0.5", "px-[12px]", "-mt-3", "md:gap-x-3", "hover:!p-3", "inset-x-7"];
  assert.ok(bad.length);
  for (const c of bad) assert.deepEqual(offGrid(cls(c)), [c], c);
});

test("offGrid passes even steps, step 1, 8-multiple px and non-steps", () => {
  const good = ["gap-2", "p-4", "px-1", "-mt-2", "p-[16px]", "p-[4px]", "top-1/2", "left-1/2", "inset-0", "space-x-reverse", "size-3", "h-5", "mt-auto", "md:p-(--gap)", "text-sm"];
  assert.ok(good.length);
  for (const c of good) assert.deepEqual(offGrid(cls(c)), [], c);
});

const patch = ["@@ -1,3 +1,4 @@", " keep", '-  className="gap-3"', '+  className="gap-5"', " context", "\\ No newline at end of file", "@@ -20,2 +21,3 @@", " ctx", "+++i;", "+added", " end"].join("\n");

test("addedLines numbers lines in the new file and skips removed and context lines", () => {
  assert.deepEqual(addedLines(patch), [
    { line: 2, text: '  className="gap-5"' },
    { line: 22, text: "++i;" },
    { line: 23, text: "added" },
  ]);
});

test("errorsFor names file, line and class, and ignores files outside the UI list", () => {
  const files = [
    { filename: "web/src/a.tsx", status: "modified", changes: 2, patch },
    { filename: "docs/x.tsx", status: "modified", changes: 2, patch },
    { filename: "web/src/b.tsx", status: "modified", changes: 1, patch: '@@ -1 +1 @@\n-  className="p-3"\n+  className="p-2"' },
  ];
  assert.deepEqual(errorsFor(files, ["web/src/a.tsx", "web/src/b.tsx"]), ["::error file=web/src/a.tsx,line=2::gap-5 is off the 8px grid"]);
});

test("errorsFor fails a file whose diff GitHub left out", () => {
  const errors = errorsFor([{ filename: "web/src/big.tsx", status: "modified", changes: 5000 }], ["web/src/big.tsx"]);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /web\/src\/big\.tsx/);
});

test("errorsFor skips binary, renamed and removed files", () => {
  const files = [
    { filename: "web/public/icon.png", status: "added", changes: 0 },
    { filename: "web/src/gone.tsx", status: "removed", changes: 9000 },
  ];
  assert.deepEqual(errorsFor(files, files.map((f) => f.filename)), []);
});

test("unwrappable flags truncate and whitespace-nowrap, with variants and !", () => {
  const bad = ["truncate", "whitespace-nowrap", "desktop:truncate", "desktop:whitespace-nowrap", "!whitespace-nowrap", "truncate!"];
  assert.ok(bad.length);
  for (const c of bad) assert.deepEqual(unwrappable(`<p className="body ${c}">`), [c], c);
});

test("unwrappable passes words and classes that only look like them", () => {
  const good = ['const label = "truncated text";', '<p className="text-ellipsis line-clamp-2 text-truncate-x">', "truncate(name)"];
  assert.ok(good.length);
  for (const line of good) assert.deepEqual(unwrappable(line), [], line);
});

test("unwrappable lets a line through only with a reason", () => {
  assert.deepEqual(unwrappable('<p className="truncate" /* wrap-exempt: a month label is one word */>'), []);
  assert.deepEqual(unwrappable('const axis = "whitespace-nowrap"; // wrap-exempt: ticks'), []);
  for (const bare of ["// wrap-exempt:", "// wrap-exempt:   ", "/* wrap-exempt: */", "{/* wrap-exempt:*/}"])
    assert.deepEqual(unwrappable(`<p className="truncate"> ${bare}`), ["truncate"], bare);
});

test("errorsFor fails an added truncate in Revenue only", () => {
  const added = '@@ -1,2 +1,2 @@\n <p className="truncate">\n-old\n+  <p className="truncate">';
  const files = ["revenue/src/x.tsx", "web/src/x.tsx", "bedrock/src/x.tsx"].map((filename) => ({ filename, status: "modified", changes: 2, patch: added }));
  assert.deepEqual(errorsFor(files, files.map((f) => f.filename)), [
    '::error file=revenue/src/x.tsx,line=2::truncate cuts pt-BR text; let it wrap, or add "wrap-exempt: <why>" on this line (revenue/CLAUDE.md)',
  ]);
});

test("the script fails when UI_FILES names no file, instead of checking nothing", () => {
  const files = JSON.stringify([{ filename: "web/src/x.tsx", status: "modified", changes: 1, patch: '@@ -1 +1 @@\n+<p className="p-3">' }]);
  const run = (uiFiles) => {
    const env = { ...process.env, UI_FILES: uiFiles };
    if (uiFiles === undefined) delete env.UI_FILES;
    return spawnSync(process.execPath, [fileURLToPath(new URL("./spacing-grid.mjs", import.meta.url))], { input: files, env, encoding: "utf8" });
  };
  for (const none of [undefined, "", "\n"]) {
    const { status, stderr } = run(none);
    assert.equal(status, 1);
    assert.match(stderr, /UI_FILES/);
  }
  const offGridClass = run("web/src/x.tsx");
  assert.equal(offGridClass.status, 1);
  assert.match(offGridClass.stdout, /p-3 is off the 8px grid/);
  assert.equal(run("web/src/other.tsx").status, 0);
});
