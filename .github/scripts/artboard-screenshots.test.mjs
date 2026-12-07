import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { artboardFiles, artboardStates, declaredOnMain, queryOf } from "./artboard-screenshots.mjs";

const { parts } = createRequire(import.meta.url)("./dc-runtime.js");
const theme = { editor: "enum", options: ["dark", "light"], default: "dark" };
const locale = { editor: "enum", options: ["pt-BR", "en"], default: "pt-BR" };
const declared = {
  theme,
  locale,
  view: { editor: "enum", options: ["ready", "empty", "error"], default: "ready" },
  ranOut: { editor: "boolean", default: false },
  history: { editor: "boolean", default: true },
  $preview: { width: 390, height: 844 },
};

test("the states are the default, then each other enum value and each flipped boolean, one prop at a time", () => {
  assert.deepEqual(artboardStates(declared), [
    { overrides: {}, caption: "default" },
    { overrides: { view: "empty" }, caption: "view=empty" },
    { overrides: { view: "error" }, caption: "view=error" },
    { overrides: { ranOut: true }, caption: "ranOut=true" },
    { overrides: { history: false }, caption: "history=false" },
  ]);
});

test("an artboard that declares only a theme has just the default state", () => {
  assert.deepEqual(artboardStates({ theme, $preview: { width: 1, height: 1 } }), [{ overrides: {}, caption: "default" }]);
});

test("the query keeps theme and locale at dark and pt-BR when declared, then the overrides", () => {
  assert.equal(queryOf(declared, { overrides: { view: "empty" } }), "?theme=dark&locale=pt-BR&view=empty");
  assert.equal(queryOf({ theme }, { overrides: {} }), "?theme=dark");
  assert.equal(queryOf({ view: declared.view }, { overrides: { view: "empty" } }), "?view=empty");
});

test("a state is on main only when main declares its prop and, for an enum, its option", () => {
  const state = { overrides: { view: "error" } };
  assert.equal(declaredOnMain(declared, state), true);
  assert.equal(declaredOnMain({ ...declared, view: { ...declared.view, options: ["ready", "empty"] } }, state), false);
  assert.equal(declaredOnMain({ theme }, state), false);
  assert.equal(declaredOnMain({ ...declared, ranOut: { editor: "enum", options: ["no"], default: "no" } }, { overrides: { ranOut: true } }), false);
  assert.equal(declaredOnMain({}, { overrides: {} }), true);
});

test("only Homeowner and Revenue artboards are picked", () => {
  assert.deepEqual(
    artboardFiles(["docs/design/revenue/Goals.dc.html", "docs/design/homeowner/Home.dc.html", "docs/design/bedrock/X.dc.html", "docs/design/revenue/README.md", "web/src/a.tsx"]),
    ["docs/design/revenue/Goals.dc.html", "docs/design/homeowner/Home.dc.html"],
  );
});

test("every Homeowner and Revenue artboard expands to the default state first, with a unique caption each", () => {
  for (const app of ["homeowner", "revenue"]) {
    const dir = new URL(`../../docs/design/${app}/`, import.meta.url);
    const files = readdirSync(dir).filter((f) => f.endsWith(".dc.html"));
    assert.ok(files.length > 10, `found only ${files.length} ${app} artboards`);
    for (const file of files) {
      const states = artboardStates(parts(readFileSync(new URL(file, dir), "utf8")).declared);
      assert.equal(states[0].caption, "default", file);
      assert.equal(new Set(states.map((s) => s.caption)).size, states.length, file);
    }
  }
});
