import assert from "node:assert/strict";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { withScreenshots } from "./bedrock-screenshots.mjs";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { artboardPath, compareBoxes, HEIGHT_EXEMPT, heightFailures, leftoversIn, MAX_HEIGHT_EXEMPT, MAX_MEASURE_EXEMPT, MEASURE_EXEMPT, measureBoxes, measureFailures, overflowOf, reportMeasureFailures, MAX_TABLE_ROWS, pairsMarkdown, roleSelectors, ROLES, serveArtboard, undersized } from "./artboards.mjs";

const prefix = "https://example.test/";
const images = {
  Mobile: [
    { route: "/goals", after: `${prefix}auto-revenue-goals-mobile-app.png`, design: `${prefix}auto-revenue-goals-mobile-design.png` },
    { route: "/plan", after: `${prefix}auto-revenue-plan-desktop-app.png`, design: null },
  ],
  Desktop: [],
};

test("pairs the after and the artboard, and says 'no artboard' for a missing side", () => {
  const { Mobile } = pairsMarkdown(images);
  assert.equal(Mobile.length, 1);
  assert.match(Mobile[0], /<th>After<\/th><th>Artboard<\/th><\/tr>/);
  assert.doesNotMatch(Mobile[0], /<th>Before<\/th>|<th>App<\/th>/);
  assert.match(Mobile[0], /alt="\/goals Mobile after"/);
  assert.match(Mobile[0], /alt="\/goals Mobile design"/);
  const plan = Mobile[0].slice(Mobile[0].indexOf("/plan"));
  assert.match(plan, /<img src="[^"]*plan-desktop-app\.png"[^>]*><\/td><td>no artboard<\/td>/);
  assert.equal(Mobile[0].match(/no artboard/g).length, 1);
});

const withBefore = [
  { route: "/goals", caption: "empty list", before: `${prefix}auto-b.png`, after: `${prefix}auto-a.png`, design: `${prefix}auto-d.png` },
  { route: "/plan", before: null, after: `${prefix}auto-a2.png`, design: `${prefix}auto-d2.png` },
  { route: "/more", before: null, note: "was not routed", after: `${prefix}auto-a3.png`, design: null },
];

test("three columns, a caption row naming the state, and a note for a screen with no Before", () => {
  const [line] = pairsMarkdown({ Mobile: withBefore }).Mobile;
  assert.match(line, /<th>Before<\/th><th>After<\/th><th>Artboard<\/th>/);
  assert.match(line, /<tr><td colspan="3"><code>\/goals<\/code> empty list<\/td><\/tr><tr><td><img src="[^"]*b\.png" alt="\/goals Mobile before"><\/td><td><img[^>]*a\.png" alt="\/goals Mobile after"><\/td><td><img[^>]*d\.png" alt="\/goals Mobile design"><\/td><\/tr>/);
  assert.match(line, /<td>new screen<\/td><td><img[^>]*a2\.png/);
  assert.match(line, /<td>was not routed<\/td>/);
  assert.equal(line.match(/<td>no artboard<\/td>/g).length, 1);
});

test("no row with an artboard field drops that column", () => {
  const [line] = pairsMarkdown({ Mobile: withBefore.slice(0, 2).map(({ design, ...r }) => r) }).Mobile;
  assert.match(line, /<th>Before<\/th><th>After<\/th><\/tr>/);
  assert.doesNotMatch(line, /Artboard|design/);
  assert.match(line, /colspan="2"/);
});

test("the measure row spans every column", () => {
  const [line] = pairsMarkdown({ Mobile: [{ ...withBefore[0], measure }] }).Mobile;
  assert.match(line, /<tr><td colspan="3"><details>/);
});

test("shooting again with a Before column replaces the table", () => {
  const md = pairsMarkdown({ Mobile: withBefore });
  const once = withScreenshots("Closes #1\n\n### Mobile\n", prefix, md);
  assert.equal(withScreenshots(once, prefix, md), once);
  assert.equal(once.match(/<table>/g).length, 1);
});

test("a heading with no routes gets no lines", () => {
  assert.deepEqual(pairsMarkdown(images).Desktop, []);
});

test("shooting again replaces the table instead of piling up headers", () => {
  const md = pairsMarkdown({ Mobile: images.Mobile, Desktop: images.Mobile });
  const body = "Closes #1\n\n### Mobile\n\n### Desktop\n";
  const once = withScreenshots(body, prefix, md);
  assert.match(once, /<img src=/);
  assert.equal(withScreenshots(once, prefix, md), once);
});

test("routes support.js to the stand-in, bedrock to the design system, the rest to the directory", () => {
  const dir = resolve("/tmp/artboards");
  assert.match(artboardPath(dir, "/support.js"), /\.github\/scripts\/dc-runtime\.js$/);
  const bedrock = artboardPath(dir, "/ds/bedrock/tokens.css");
  assert.equal(bedrock, resolve(fileURLToPath(new URL("../../docs/design/bedrock/tokens.css", import.meta.url))));
  assert.equal(artboardPath(dir, "/Goals.dc.html"), join(dir, "Goals.dc.html"));
  assert.equal(artboardPath(dir, "/ds/bedrock/tokens.css", "/tmp/main/bedrock"), resolve("/tmp/main/bedrock/tokens.css"));
  assert.match(artboardPath(dir, "/support.js", "/tmp/main/bedrock"), /dc-runtime\.js$/);
});

test("refuses a path that leaves the directory", () => {
  const dir = resolve("/tmp/artboards");
  for (const p of ["/../x", "/a/../../x", "/%2e%2e/x", "/ds/bedrock/../../x"]) assert.equal(artboardPath(dir, p), null, p);
});

test("finds each marker of the template language, and passes clean markup", () => {
  assert.equal(leftoversIn("<p>ok</p>"), null);
  assert.equal(leftoversIn("<p>{{x}}</p>"), "{{");
  assert.equal(leftoversIn("<sc-if value='a'></sc-if>"), "<sc-if");
  assert.equal(leftoversIn("<sc-for list='a'></sc-for>"), "<sc-for");
});

test("passes a page that fits and names the widest element of one that overflows", () => {
  assert.equal(overflowOf("/", { scrollWidth: 375, innerWidth: 375, offenders: [] }), null);
  const message = overflowOf("/more", { scrollWidth: 412, innerWidth: 375, offenders: [{ description: "<td> small", right: 390 }, { description: "<table> wide", right: 412 }] });
  assert.match(message, /\/more/);
  assert.match(message, /412px wide in a 375px/);
  assert.match(message, /<table> wide/);
  assert.doesNotMatch(message, /small/);
});

// A route that answers like Playwright's: fulfilling a file that is not there rejects.
function fakeRoute(url, resourceType) {
  const answers = [];
  return {
    answers,
    request: () => ({ url: () => url, resourceType: () => resourceType }),
    fulfill: async (answer) => {
      if (answer.path && !(await import("node:fs")).existsSync(answer.path)) throw new Error("ENOENT");
      answers.push(answer.status);
    },
  };
}

test("a stylesheet that is not there is reported, a missing script or image is not", async () => {
  const dir = mkdtempSync(join(tmpdir(), "artboards-"));
  writeFileSync(join(dir, "ok.css"), "a{}");
  const missing = [];
  const there = fakeRoute("http://artboard.test/ok.css", "stylesheet");
  await serveArtboard(there, dir, missing);
  assert.deepEqual([there.answers, missing], [[200], []]);
  const gone = fakeRoute("http://artboard.test/home.css", "stylesheet");
  await serveArtboard(gone, dir, missing);
  assert.deepEqual([gone.answers, missing], [[404], ["/home.css"]]);
  const outside = fakeRoute("http://artboard.test/..%2Fx.css", "stylesheet");
  await serveArtboard(outside, dir, missing);
  assert.deepEqual(missing, ["/home.css", "/..%2Fx.css"]);
  await serveArtboard(fakeRoute("http://artboard.test/logo.png", "image"), dir, missing);
  assert.equal(missing.length, 2);
});

test("undersized: an element shorter than it declares, or at zero, fails", () => {
  assert.equal(undersized(48, 26), true); // the Chores search box before the fix
  assert.equal(undersized(48, 0), true);
  assert.equal(undersized(48, 48), false);
  assert.equal(undersized(48, 47.6), false);
  assert.equal(undersized(64, 80), false);
});

test("heightFailures names the file and the element, and keeps the exemption list honest", () => {
  const found = [{ description: '<label.br-search__box> "Buscar"', declared: 48, rendered: 26 }];
  const [message, ...more] = heightFailures("homeowner/Chores.dc.html", found, {});
  assert.equal(more.length, 0);
  assert.match(message, /^homeowner\/Chores\.dc\.html: <label\.br-search__box>.* declares 48px but renders 26px$/);
  const exempt = { "homeowner/Chores.dc.html": "reason" };
  assert.deepEqual(heightFailures("homeowner/Chores.dc.html", found, exempt), []);
  assert.match(heightFailures("homeowner/Chores.dc.html", [], exempt)[0], /remove it from HEIGHT_EXEMPT/);
  assert.deepEqual(heightFailures("homeowner/Chores.dc.html", [], {}), []);
});

const box = (extra = {}) => ({ x: 16, width: 358, height: 64, gap: 0, ...extra });

test("a row of 72px against 64px (12px against 8px padding) is one height difference", () => {
  const { diffs, small } = compareBoxes({ row: [box({ height: 72 })] }, { row: [box()] });
  assert.deepEqual(diffs, [{ role: "row", index: 0, prop: "height", app: 72, design: 64 }]);
  assert.equal(small, 0);
});

test("a 3px difference is counted as small, 4px too, and 5px is a difference", () => {
  const three = compareBoxes({ row: [box({ height: 67 })] }, { row: [box()] });
  assert.deepEqual(three, { diffs: [], small: 1 });
  assert.equal(compareBoxes({ row: [box({ height: 68 })] }, { row: [box()] }).diffs.length, 0);
  assert.equal(compareBoxes({ row: [box({ height: 69 })] }, { row: [box()] }).diffs.length, 1);
});

test("x, width and the gap above are compared too, and a first element has no gap", () => {
  const { diffs } = compareBoxes({ row: [box({ gap: null }), box({ x: 24, width: 342, gap: 16 })] }, { row: [box({ gap: null }), box({ gap: 0 })] });
  assert.deepEqual(diffs.map((d) => d.prop), ["x", "width", "gap"]);
  assert.ok(diffs.every((d) => d.index === 1));
});

test("three rows in the app against five in the artboard is a count difference, and the first three still compare", () => {
  const { diffs } = compareBoxes({ row: [box(), box(), box({ height: 80 })] }, { row: [box(), box(), box(), box(), box()] });
  assert.deepEqual(diffs, [
    { role: "row", prop: "count", app: 3, design: 5 },
    { role: "row", index: 2, prop: "height", app: 80, design: 64 },
  ]);
});

test("a role missing on one side is a count difference, and a role on neither side is nothing", () => {
  assert.deepEqual(compareBoxes({ "bottom-bar": [] }, { "bottom-bar": [box()] }).diffs, [{ role: "bottom-bar", prop: "count", app: 0, design: 1 }]);
  assert.deepEqual(compareBoxes({ row: [] }, {}), { diffs: [], small: 0 });
});

test("roles stay separate: a list box never matches a row box", () => {
  const { diffs } = compareBoxes({ list: [box({ height: 200 })], row: [box()] }, { list: [box({ height: 200 })], row: [box({ height: 200 })] });
  assert.deepEqual(diffs, [{ role: "row", index: 0, prop: "height", app: 64, design: 200 }]);
});

test("each role maps a design selector to the data-slot Bedrock sets, and the selectors per side are keyed by role", () => {
  assert.ok(ROLES.length >= 10);
  assert.ok(ROLES.every(({ role, design, app, bedrock }) => role && design && /\[data-slot=/.test(app) && typeof bedrock === "boolean"));
  assert.equal(new Set(ROLES.map((r) => r.role)).size, ROLES.length);
  assert.match(roleSelectors("design").row, /\.hm-item/);
  assert.match(roleSelectors("design").row, /\.br-listrow/);
  assert.match(roleSelectors("app").row, /\[data-slot=row\]/);
  assert.match(roleSelectors("app").row, /\[data-slot=list-row\]/);
});

test("a card behind a scrim is not counted, a card inside a Sheet or Dialog is", () => {
  const selector = roleSelectors("app").card;
  assert.match(selector, /:root:not\(:has\(\[data-slot=scrim\], \[data-slot=rank-up\]\)\) \[data-slot=card\]/);
  assert.match(selector, /\[data-slot=sheet\] \[data-slot=card\]/);
  assert.match(selector, /\[data-slot=dialog\] \[data-slot=card\]/);
});

test("the bottom bar is counted only on a page with no scrim", () => {
  const selector = roleSelectors("app")["bottom-bar"];
  assert.match(selector, /:not\(:has\(\[data-slot=scrim\], \[data-slot=rank-up\]\)\)/);
  assert.match(selector, /\[data-slot=bottom-bar\]$/);
});

test("Revenue's page headers and month pickers are measured through their rv-* layout classes", () => {
  const design = roleSelectors("design");
  for (const c of [".rv-head", ".rv-phone__head"]) assert.ok(design["page-header"].split(", ").includes(c), c);
  for (const c of [".rv-period", ".rv-head .rv-tools > .br-btn:has(> .ri-calendar)"]) assert.ok(design.field.split(", ").includes(c), c);
});

test("a padded .rv-phone__head or .hm-head is measured by its content box, other elements by their border box", () => {
  const el = (cls, rect) => ({ matches: (s) => s.split(", ").includes(`.${cls}`), checkVisibility: () => true, getClientRects: () => [1], getBoundingClientRect: () => rect });
  const head = el("rv-phone__head", { left: 0, top: 0, right: 375, bottom: 148, width: 375, height: 148 });
  const plain = el("rv-head", { left: 0, top: 0, right: 375, bottom: 148, width: 375, height: 148 });
  const hm = el("hm-head", { left: 0, top: 0, right: 390, bottom: 84, width: 390, height: 84 });
  globalThis.document = { querySelectorAll: (s) => (s === "head" ? [head] : s === "hm" ? [hm] : [plain]) };
  globalThis.getComputedStyle = () => ({ paddingLeft: "16px", paddingRight: "16px", paddingTop: "24px", paddingBottom: "8px" });
  try {
    const m = measureBoxes({ a: "head", b: "plain", c: "hm" });
    assert.deepEqual(m.a, [{ x: 16, width: 343, height: 116, gap: null }]);
    assert.deepEqual(m.b, [{ x: 0, width: 375, height: 148, gap: null }]);
    assert.deepEqual(m.c, [{ x: 16, width: 358, height: 52, gap: null }]);
  } finally {
    delete globalThis.document;
    delete globalThis.getComputedStyle;
  }
});

test("the step-indicator selector matches the markup of the onboarding artboards, and their classes have CSS", () => {
  const selector = roleSelectors("design")["step-indicator"];
  const css = readFileSync(new URL("../../docs/design/bedrock/components/bundle.css", import.meta.url), "utf8");
  for (const name of ["OnboardHome", "OnboardBaseline", "OnboardRestrictions", "OnboardPreferences", "OnboardReminders"]) {
    const html = readFileSync(new URL(`../../docs/design/homeowner/${name}.dc.html`, import.meta.url), "utf8");
    const classes = selector.match(/\.[\w-]+/g).map((c) => c.slice(1));
    assert.ok(classes.length > 0);
    // The selector's class is on an element, and every class the artboard uses for the indicator is styled by the bundle.
    for (const c of classes) assert.match(html, new RegExp(`class="${c}"`), `${name}: .${c}`);
    for (const c of new Set(html.match(/br-step-indicator[\w-]*/g))) assert.ok(css.includes(`.${c}`), `${name}: .${c} has no CSS`);
    assert.doesNotMatch(html, /br-stepper/, name);
  }
});

const measure = { diffs: [{ role: "row", index: 0, prop: "height", app: 72, design: 64 }, { role: "list", prop: "count", app: 1, design: 2 }], small: 5 };

test("a pair's differences are one details block on the same line as its table, in a row after the images", () => {
  const { Mobile } = pairsMarkdown({ Mobile: [{ ...images.Mobile[0], measure }] });
  assert.equal(Mobile.length, 1);
  assert.ok(!Mobile[0].includes("\n"));
  assert.match(Mobile[0], /<\/tr><tr><td colspan="2"><details><summary>2 differences over 4px, 5 smaller<\/summary><table>/);
  assert.match(Mobile[0], /<td>row #1<\/td><td>height<\/td><td>72<\/td><td>64<\/td>/);
  assert.match(Mobile[0], /<td>list<\/td><td>count<\/td><td>1<\/td><td>2<\/td>/);
});

test("a pair with only small differences says how many, and one with none shows no details", () => {
  const small = pairsMarkdown({ Mobile: [{ ...images.Mobile[0], measure: { diffs: [], small: 3 } }] }).Mobile[0];
  assert.match(small, /0 differences over 4px, 3 smaller/);
  assert.doesNotMatch(pairsMarkdown({ Mobile: [{ ...images.Mobile[0], measure: { diffs: [], small: 0 } }] }).Mobile[0], /details/);
  assert.doesNotMatch(pairsMarkdown(images).Mobile[0], /details/);
});

test("a long table is cut at the cap and says how many are in the log", () => {
  const diffs = Array.from({ length: MAX_TABLE_ROWS + 7 }, (_, i) => ({ role: "row", index: i, prop: "height", app: 80, design: 64 }));
  const line = pairsMarkdown({ Mobile: [{ ...images.Mobile[0], measure: { diffs, small: 0 } }] }).Mobile[0];
  assert.equal(line.match(/<td>row #/g).length, MAX_TABLE_ROWS);
  assert.match(line, /7 more in the check's log/);
  assert.match(line, new RegExp(`${MAX_TABLE_ROWS + 7} differences over 4px`));
  const exact = pairsMarkdown({ Mobile: [{ ...images.Mobile[0], measure: { diffs: diffs.slice(0, MAX_TABLE_ROWS), small: 0 } }] }).Mobile[0];
  assert.doesNotMatch(exact, /more in the check's log/);
});

test("shooting again with differences replaces the whole pair instead of piling up", () => {
  const md = pairsMarkdown({ Mobile: images.Mobile.map((r) => ({ ...r, measure })), Desktop: [] });
  const body = "Closes #1\n\n### Mobile\n\n### Desktop\n";
  const once = withScreenshots(body, prefix, md);
  assert.match(once, /<details>/);
  assert.equal(withScreenshots(once, prefix, md), once);
  assert.equal(once.match(/<details>/g).length, 2);
});

test("the note for rows left out names each state by its caption", () => {
  const rows = ["Empty", "Full"].map((caption) => ({ route: "/goals", caption, after: `${prefix}a.png` }));
  const [line] = pairsMarkdown({ Mobile: rows }, 1).Mobile;
  assert.match(line, /1 more state not shown: \/goals Full/);
});

// measureFailures: one row per case. `d` builds a compareBoxes answer with the given differences.
const d = (role, prop, app, design, index = 0) => ({ role, index, prop, app, design });
const result = (...diffs) => ({ diffs, small: 0 });
const check = (now, before, exempt = {}) => measureFailures("web Today", now, before, exempt, 390);

test("a difference main does not have is new and fails, naming the route, width, element, property and both values", () => {
  const { failures, diffs } = check(result(d("row", "height", 72, 64)), result());
  assert.deepEqual(failures, ["web Today 390: row #1 height app 72 design 64 (new)"]);
  assert.equal(diffs[0].status, "new");
});

test("a difference larger than on main is worse and fails, with main's value", () => {
  const { failures, diffs } = check(result(d("row", "height", 80, 64)), result(d("row", "height", 72, 64)));
  assert.deepEqual(failures, ["web Today 390: row #1 height app 80 design 64 (main 72)"]);
  assert.equal(diffs[0].status, "worse");
});

test("the same difference as on main is listed and does not fail; rounding does not make it worse", () => {
  for (const app of [72, 72.4]) {
    const { failures, diffs } = check(result(d("row", "height", app, 64)), result(d("row", "height", 72, 64)));
    assert.deepEqual(failures, []);
    assert.deepEqual([diffs[0].status, diffs[0].main], ["on-main", 72]);
  }
});

test("a smaller difference than on main passes", () => {
  const { failures, diffs } = check(result(d("row", "height", 69, 64)), result(d("row", "height", 80, 64)));
  assert.deepEqual(failures, []);
  assert.equal(diffs[0].status, "on-main");
});

test("main's difference is matched by role, index and property, not by value alone", () => {
  const { failures } = check(result(d("row", "height", 72, 64, 1), d("row", "x", 72, 64, 0)), result(d("row", "height", 72, 64, 0)));
  assert.equal(failures.length, 2);
});

test("a count mismatch is new, worse when it grew, and on main when it did not", () => {
  const count = (app, design) => ({ role: "card", prop: "count", app, design });
  assert.deepEqual(check(result(count(0, 2)), result()).failures, ["web Today 390: card count app 0 design 2 (new)"]);
  assert.deepEqual(check(result(count(0, 3)), result(count(0, 2))).failures, ["web Today 390: card count app 0 design 3 (main 0)"]);
  assert.deepEqual(check(result(count(0, 2)), result(count(0, 2))).failures, []);
});

test("an exempt difference does not fail and names its ticket, for its pair or for every pair of the app", () => {
  for (const key of ["web Today page-header x", "web * page-header x"]) {
    const { failures, diffs } = check(result(d("page-header", "x", 16, 0)), result(), { [key]: "#1128" });
    assert.deepEqual(failures, [], key);
    assert.deepEqual([diffs[0].status, diffs[0].ticket], ["exempt", "#1128"]);
  }
  assert.equal(check(result(d("page-header", "x", 16, 0)), result(), { "revenue * page-header x": "#1" }).failures.length, 1);
});

test("a concrete exempt entry that no longer shows fails with remove it; a wildcard one and another pair's do not", () => {
  assert.deepEqual(check(result(), result(), { "web Today page-header x": "#1128" }).failures, ['web Today 390: page-header x measures clean, remove "web Today page-header x" from MEASURE_EXEMPT']);
  assert.deepEqual(check(result(), result(), { "web * page-header x": "#1128", "web Chores page-header x": "#1128" }).failures, []);
});

test("with no Before (null or undefined) every difference over 4px fails", () => {
  for (const before of [null, undefined]) {
    assert.equal(check(result(d("row", "height", 72, 64), d("list", "gap", 20, 8)), before).failures.length, 2, String(before));
  }
});

test("a pair measured clean fails nothing and keeps its small count", () => {
  assert.deepEqual(check({ diffs: [], small: 3 }, null), { diffs: [], small: 3, failures: [] });
});

test("the height exemptions can only shrink", () => {
  assert.equal(Object.keys(HEIGHT_EXEMPT).length, MAX_HEIGHT_EXEMPT);
});

test("the exemptions name a ticket each and can only shrink", () => {
  assert.equal(Object.keys(MEASURE_EXEMPT).length, MAX_MEASURE_EXEMPT);
  for (const [key, ticket] of Object.entries(MEASURE_EXEMPT)) {
    assert.match(ticket, /^#\d+$/, key);
    assert.equal(key.split(" ").length, 4, key);
  }
});

test("the failure file gets one line per message, and nothing without any or without a file", () => {
  const dir = mkdtempSync(join(tmpdir(), "measure-"));
  const file = join(dir, "failures.txt");
  reportMeasureFailures([], file);
  reportMeasureFailures(["a"], file);
  reportMeasureFailures(["b", "c"], file);
  assert.equal(readFileSync(file, "utf8"), "a\nb\nc\n");
});

test("the table lists each difference with main's value and its status", () => {
  const diffs = [{ ...d("row", "height", 72, 64), status: "on-main", main: 72 }, { ...d("card", "x", 8, 0), status: "exempt", ticket: "#1129" }, { ...d("list", "gap", 20, 8), status: "new" }];
  const line = pairsMarkdown({ Mobile: [{ ...images.Mobile[0], measure: { diffs, small: 0 } }] }).Mobile[0];
  assert.match(line, /<td>row #1<\/td><td>height<\/td><td>72<\/td><td>64<\/td><td>72<\/td><td>on main<\/td>/);
  assert.match(line, /<td>exempt \(#1129\)<\/td>/);
  assert.match(line, /<td>list #1<\/td><td>gap<\/td><td>20<\/td><td>8<\/td><td><\/td><td>new<\/td>/);
});

test("the page behind the rank-up moment is not measured, but the moment's own heading line is", () => {
  const app = roleSelectors("app");
  assert.match(app["page-header"], /:root:not\(:has\(\[data-slot=rank-up\]\)\) \[data-slot=/);
  for (const role of ["list", "row", "section-heading"]) assert.match(app[role], /:root:not\(:has\(\[data-slot=rank-up\], \[data-slot=scrim\]\)\) \[data-slot=/, role);
  for (const role of ["list", "row", "section-heading"]) {
    assert.match(app[role], /\[data-slot=sheet\] \[data-slot=/, role);
    assert.match(app[role], /\[data-slot=dialog\] \[data-slot=/, role);
  }
  assert.match(app["section-heading"], /\[data-slot=rank-up\] \[data-slot=section-heading\]/);
});
