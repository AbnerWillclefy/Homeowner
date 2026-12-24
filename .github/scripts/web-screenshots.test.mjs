import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { pairsMarkdown } from "./artboards.mjs";
import { withScreenshots } from "./bedrock-screenshots.mjs";
import { axeFailures, headingFailures, rowsFrom } from "./web-screenshots.mjs";

const prefix = "https://example.test/";
const row = (artboard, route, extra = {}) => ({ artboard, route, app: `auto-web-${artboard.toLowerCase()}-mobile-app.png`, design: `auto-web-${artboard.toLowerCase()}-mobile-design.png`, overflow: null, exempt: false, ...extra });

test("an overflow that is not exempt is returned with its message, so the check fails", () => {
  const message = "Chores scrolls sideways: page is 412px wide in a 390px viewport; widest element <table> wide ends at 412px";
  const { overflowing } = rowsFrom([row("Main", "/"), row("Chores", "/chores", { overflow: message })], prefix);
  assert.deepEqual(overflowing, [message]);
  assert.match(overflowing[0], /<table> wide/);
});

test("an exempt overflow does not fail the check", () => {
  const { overflowing } = rowsFrom([row("Chores", "/chores", { overflow: "wide", exempt: true })], prefix);
  assert.deepEqual(overflowing, []);
});

test("the rows come out as one pt-BR table, labelled by route and artboard, with both images", () => {
  const { rows } = rowsFrom([row("Main", "/"), row("CheckIn", "/")], prefix);
  const md = pairsMarkdown({ "pt-BR": rows });
  assert.deepEqual(Object.keys(md), ["pt-BR"]);
  assert.equal(md["pt-BR"].length, 1);
  assert.match(md["pt-BR"][0], /<code>\/ · CheckIn<\/code>[\s\S]*<code>\/ · Main<\/code>/);
  assert.match(md["pt-BR"][0], /src="https:\/\/example\.test\/auto-web-main-mobile-design\.png"/);
  assert.doesNotMatch(md["pt-BR"][0], /no artboard/);
  assert.match(md["pt-BR"][0], /<th>After<\/th><th>Artboard<\/th>/);
  assert.doesNotMatch(md["pt-BR"][0], /<th>App<\/th>/);
});

test("a Revenue table already in the description survives the web table, and an old web table is replaced", () => {
  const rev = `![](${prefix}auto-revenue-home-mobile.png)`;
  const old = `![](${prefix}auto-web-old.png)`;
  const body = `### Mobile\n\n${rev}\n\n### pt-BR\n\n${old}\n`;
  const out = withScreenshots(body, prefix, { "pt-BR": [`![](${prefix}auto-web-new.png)`] }, `${prefix}auto-web-`);
  assert.ok(out.includes(rev));
  assert.ok(!out.includes(old));
  assert.ok(out.includes("auto-web-new.png"));
});

const diff = { role: "row", index: 0, prop: "height", app: 72, design: 64 };
const measure = { diffs: [diff], small: 2 };

test("a difference main also has is listed in its row and does not fail", () => {
  const { rows, overflowing, measureFailures } = rowsFrom([row("Main", "/", { measure, before: "b.png", beforeMeasure: measure })], prefix);
  assert.deepEqual([overflowing, measureFailures], [[], []]);
  assert.equal(rows[0].measure.diffs[0].status, "on-main");
  assert.match(pairsMarkdown({ "pt-BR": rows })["pt-BR"][0], /1 difference over 4px, 2 smaller/);
});

test("a difference missing from main's measure fails with its message", () => {
  const { measureFailures } = rowsFrom([row("Main", "/", { measure, before: "b.png", beforeMeasure: { diffs: [], small: 0 } })], prefix);
  assert.deepEqual(measureFailures, ["web Main 390: row #1 height app 72 design 64 (new)"]);
});

test("a screen with no Before (new, or a state main cannot open) is held to the full rule", () => {
  for (const extra of [{ before: null, note: "new screen" }, { before: null, note: "state not on main", beforeMeasure: measure }, {}]) {
    assert.equal(rowsFrom([row("Main", "/", { measure, ...extra })], prefix).measureFailures.length, 1, JSON.stringify(extra));
  }
});

const v = (impact, id = "color-contrast") => ({ id, impact, targets: [".muted", ".other"] });

test("a serious or critical axe violation fails with the screen and the rule; moderate and minor do not", () => {
  assert.deepEqual(axeFailures([row("Chores", "/chores", { axe: [v("serious")] })]), ["Chores: color-contrast (serious) at .muted"]);
  assert.deepEqual(axeFailures([row("Chores", "/chores", { axe: [v("critical")] })]), ["Chores: color-contrast (critical) at .muted"]);
  assert.deepEqual(axeFailures([row("Chores", "/chores", { axe: [v("moderate"), v("minor")] })]), []);
});

test("an exempt screen passes while it has a serious violation, and is told to leave the list when it has none", () => {
  assert.deepEqual(axeFailures([row("Chores", "/chores", { axe: [v("serious")], axeExempt: true })]), []);
  assert.deepEqual(axeFailures([row("Chores", "/chores", { axe: [v("minor")], axeExempt: true })]), ["remove Chores from AXE_EXEMPT"]);
});

test("before, after, note and caption reach the row, with the URL prefix on the file names", () => {
  const { rows } = rowsFrom([row("Main", "/", { before: "b.png", after: "a.png", caption: "default" }), row("Chores", "/chores", { before: null, note: "state not on main", after: "c.png", caption: "data=no-chores" })], prefix);
  assert.deepEqual(rows.map((r) => [r.before, r.after, r.note, r.caption]), [
    [null, `${prefix}c.png`, "state not on main", "data=no-chores"],
    [`${prefix}b.png`, `${prefix}a.png`, undefined, "default"],
  ]);
  const [table] = pairsMarkdown({ "pt-BR": rows })["pt-BR"];
  assert.match(table, /<th>Before<\/th><th>After<\/th><th>Artboard<\/th>/);
  assert.match(table, /state not on main/);
  assert.match(table, /data=no-chores/);
});

test("a budget that fits two of five rows lists two and says 3 more; a large one lists all with no note", () => {
  const { rows } = rowsFrom(["A", "B", "C", "D", "E"].map((n) => row(n, `/${n.toLowerCase()}`, { before: "b.png", after: "a.png", caption: "default" })), prefix);
  const one = pairsMarkdown({ "pt-BR": rows.slice(0, 1) })["pt-BR"][0].length;
  const [two] = pairsMarkdown({ "pt-BR": rows }, one * 2 + 100)["pt-BR"];
  assert.equal(two.split("<img").length - 1, 2 * 3);
  assert.match(two, /<p>3 more states not shown: \/c · C default, \/d · D default, \/e · E default<\/p>$/);
  assert.ok(!two.includes("\n"));
  const [all] = pairsMarkdown({ "pt-BR": rows }, 1e6)["pt-BR"];
  assert.equal(all.split("<img").length - 1, 5 * 3);
  assert.doesNotMatch(all, /more state/);
});

const headed = (count, inDialog = 0) => row("Main", "/", { caption: "home · offline", h1: { count, inDialog } });

test("a state without exactly one h1 fails, naming the screen and the state", () => {
  assert.deepEqual(headingFailures([headed(0)]), ["Main (home · offline): 0 h1 exposed, expected exactly one"]);
  assert.deepEqual(headingFailures([headed(2)]), ["Main (home · offline): 2 h1 exposed, expected exactly one"]);
  assert.deepEqual(headingFailures([headed(1)]), []);
});

test("an open dialog with an h1 fails, and one h1 behind it passes", () => {
  assert.deepEqual(headingFailures([headed(1, 1)]), ["Main (home · offline): the open dialog has an h1; its title is the h2"]);
  assert.deepEqual(headingFailures([headed(1, 0)]), []);
});

test("a row a capture without the count wrote passes", () => {
  assert.deepEqual(headingFailures([row("Main", "/")]), []);
});

test("the script fails on a state without one h1", () => {
  const dir = mkdtempSync(join(tmpdir(), "pairs-"));
  writeFileSync(join(dir, "main.json"), JSON.stringify(headed(0)));
  const run = spawnSync(process.execPath, [fileURLToPath(new URL("./web-screenshots.mjs", import.meta.url)), prefix], { env: { ...process.env, PAIRS_RESULTS: dir, BODY: "" }, encoding: "utf8" });
  assert.notEqual(run.status, 0);
  assert.match(run.stderr, /Main \(home · offline\): 0 h1 exposed/);
});

test("a serious or critical violation of a rule outside the kept list does not fail a PWA screen", () => {
  const axe = [v("serious", "button-name"), v("critical", "aria-required-attr")];
  assert.deepEqual(axeFailures([row("Chores", "/chores", { axe })]), []);
});

test("a serious contrast or target-size violation still fails, with the screen and the rule", () => {
  assert.deepEqual(axeFailures([row("Chores", "/chores", { axe: [v("serious", "color-contrast")] })]), ["Chores: color-contrast (serious) at .muted"]);
  assert.deepEqual(axeFailures([row("Chores", "/chores", { axe: [v("serious", "target-size")] })]), ["Chores: target-size (serious) at .muted"]);
});

test("an exempt screen whose only violation is outside the kept list is told to leave AXE_EXEMPT", () => {
  assert.deepEqual(axeFailures([row("Chores", "/chores", { axe: [v("serious", "button-name")], axeExempt: true })]), ["remove Chores from AXE_EXEMPT"]);
});
