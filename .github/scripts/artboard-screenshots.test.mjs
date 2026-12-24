import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { A11Y_EXEMPT, a11yFailures, artboardFiles, artboardStates, declaredOnMain, MAX_A11Y_EXEMPT, queryOf, smallControls } from "./artboard-screenshots.mjs";

const { parts } = createRequire(import.meta.url)("./dc-runtime.js");
/** CI installs Playwright and axe-core outside the repository, locally they are the root's. */
const PLAYWRIGHT_DIR = process.env.PLAYWRIGHT_DIR ?? fileURLToPath(new URL("../../node_modules", import.meta.url));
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

test("the accessibility exemptions name a ticket and an artboard each, and can only shrink", () => {
  assert.equal(Object.keys(A11Y_EXEMPT).length, MAX_A11Y_EXEMPT);
  for (const [key, ticket] of Object.entries(A11Y_EXEMPT)) {
    assert.match(ticket, /^#\d+$/, key);
    assert.ok(existsSync(new URL(`../../docs/design/${key}`, import.meta.url)), key);
  }
});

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

const violation = (impact, id = "color-contrast") => ({ id, impact, targets: [".muted", ".other"] });
const checked = (extra, artboard = "homeowner/Home.dc.html") => [{ artboard, caption: "view=empty", ...extra }];

test("a serious or critical axe violation fails with the artboard, state, rule and element", () => {
  assert.deepEqual(a11yFailures(checked({ axe: [violation("serious"), violation("critical")] }), {}), [
    "homeowner/Home.dc.html view=empty: color-contrast (serious) at .muted",
    "homeowner/Home.dc.html view=empty: color-contrast (critical) at .muted",
  ]);
});

test("a moderate or minor axe violation does not fail", () => {
  assert.deepEqual(a11yFailures(checked({ axe: [violation("moderate"), violation("minor"), violation(null)] }), {}), []);
});

test("a control that is too small fails with its height and Bedrock's minimum", () => {
  assert.deepEqual(a11yFailures(checked({ small: [{ description: '<button.br-btn> "Salvar"', height: 40 }] }), {}), [
    'homeowner/Home.dc.html view=empty: <button.br-btn> "Salvar" is 40px tall; Bedrock\'s minimum on phones is 48px',
  ]);
});

test("an exempt artboard that still fails passes", () => {
  assert.deepEqual(a11yFailures(checked({ axe: [violation("serious")] }), { "homeowner/Home.dc.html": "#1" }), []);
});

test("an exempt artboard with nothing left to fail in any state is told to leave the list", () => {
  const exempt = { "homeowner/Home.dc.html": "#1", "revenue/NotChanged.dc.html": "#2" };
  assert.deepEqual(a11yFailures([...checked({ axe: [violation("moderate")] }), ...checked({})], exempt), [
    "homeowner/Home.dc.html: passes axe and the touch size, remove it from A11Y_EXEMPT",
  ]);
});

describe("the touch size, in a page", () => {
  let browser;
  let page;
  before(async () => {
    browser = await createRequire(join(PLAYWRIGHT_DIR, "noop.js"))("playwright").chromium.launch();
    page = await browser.newPage();
  });
  after(() => browser.close());

  /** The small controls of `body` on a `width` wide artboard, every button, field and box 40px or 24px tall. */
  const small = async (body, width = 390) => {
    await page.setContent(`<style>*{box-sizing:border-box;margin:0;padding:0;border:0}button,select,input,textarea,a,[role]{display:block;height:40px}input[type=checkbox],input[type=radio]{height:24px}label{display:block;height:48px}</style>${body}`);
    return (await smallControls(page, { width, height: 844 })).map((t) => `${t.description} ${t.height}`);
  };

  test("a 40px button on a phone artboard is too small, and a 48px one is not", async () => {
    assert.deepEqual(await small('<button class="br-btn">Salvar</button><button style="height:48px">Ok</button>'), ['<button.br-btn> "Salvar" 40']);
  });

  test("links, fields and roles are controls too", async () => {
    const found = await small('<a href="#">a</a><input><select></select><textarea></textarea><div role="button"></div><div role="tab"></div><div role="radio"></div><div role="switch"></div><div role="option"></div><div role="menuitem"></div>');
    assert.equal(found.length, 10, found.join("\n"));
  });

  test("a control that is not on screen is not measured", async () => {
    assert.deepEqual(await small('<button style="display:none">a</button><button style="visibility:hidden">b</button><a>no href</a><input type="hidden">'), []);
  });

  test("the same button on a desktop artboard passes", async () => {
    assert.deepEqual(await small("<button>Salvar</button>", 1440), []);
  });

  test("a checkbox or radio box in a 48px label passes", async () => {
    assert.deepEqual(await small('<label><input type="checkbox">a</label><label><input type="radio">b</label>'), []);
  });

  test("a field or segmented control is as tall as the box that draws it", async () => {
    const boxes = (height) =>
      ["br-input", "br-search__box"].map((box) => `<div class="${box}" style="height:${height}px"><input style="height:20px"></div>`).join("") + `<div class="br-seg" style="height:${height}px"><button style="height:38px">30D</button></div>`;
    assert.deepEqual(await small(boxes(48)), []);
    assert.deepEqual(await small(boxes(40)), ['<div.br-input> "" 40', '<div.br-search__box> "" 40', '<div.br-seg> "30D" 40']);
    // A button inside a field (a show-password eye) is its own target.
    assert.deepEqual(await small('<div class="br-input" style="height:48px"><button class="en-eye">x</button></div>'), ['<button.en-eye> "x" 40']);
  });

  test("the Sidebar is desktop only, whatever the width of its artboard", async () => {
    assert.deepEqual(await small('<nav class="br-sidebar"><a href="#" class="br-navitem">Contas</a></nav>', 256), []);
  });

  test("the Stepper's button passes", async () => {
    assert.deepEqual(await small('<button class="br-stepper__btn">+</button>'), []);
  });

  test("an icon button passes inside a list row only", async () => {
    const rows = ["br-listrow", "hm-item"].map((row) => `<div class="${row}"><button class="br-iconbtn">x</button></div>`).join("");
    assert.deepEqual(await small(rows), []);
    assert.deepEqual(await small('<div><button class="br-iconbtn">x</button></div><div class="br-listrow"><button class="br-btn">y</button></div>'), ['<button.br-iconbtn> "x" 40', '<button.br-btn> "y" 40']);
  });
});

test("on a Homeowner artboard only the kept rules fail: contrast does, an unnamed button does not", () => {
  assert.deepEqual(a11yFailures(checked({ axe: [violation("serious", "button-name"), violation("critical", "aria-required-attr")] }), {}), []);
  assert.deepEqual(a11yFailures(checked({ axe: [violation("serious", "color-contrast")] }), {}), ["homeowner/Home.dc.html view=empty: color-contrast (serious) at .muted"]);
});

test("a Revenue artboard still fails on any serious or critical rule", () => {
  assert.deepEqual(a11yFailures(checked({ axe: [violation("serious", "button-name")] }, "revenue/Pantry.dc.html"), {}), [
    "revenue/Pantry.dc.html view=empty: button-name (serious) at .muted",
  ]);
});

test("an exempt Homeowner artboard whose only failure is outside the kept list is told to leave A11Y_EXEMPT", () => {
  assert.deepEqual(a11yFailures(checked({ axe: [violation("serious", "button-name")] }), { "homeowner/Home.dc.html": "#1" }), [
    "homeowner/Home.dc.html: passes axe and the touch size, remove it from A11Y_EXEMPT",
  ]);
});

/** A phone artboard with one unreadable line in each theme and a 40px button. */
const BAD_ARTBOARD = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Bad</title><script src="./support.js"></script></head><body>
<x-dc><div class="{{theme}}"><style>.dark{color:#fff;background:#000}.light{color:#000;background:#fff}.dark .in-dark{color:#222}.light .in-light{color:#eee}button{height:40px}</style><p class="in-dark">Escuro</p><p class="in-light">Claro</p><button>Salvar</button><button></button></div></x-dc>
<script type="text/x-dc" data-dc-script data-props='{"theme":{"editor":"enum","options":["dark","light"],"default":"dark"},"$preview":{"width":390,"height":844}}'>
class Component extends DCLogic { renderVals() { return { theme: this.props.theme }; } }
</script></body></html>`;

test("the script fails a changed artboard on axe in either theme and on a small control, with the description written", () => {
  const repo = mkdtempSync(join(tmpdir(), "artboard-a11y-"));
  try {
    for (const app of ["homeowner", "revenue"]) {
      mkdirSync(join(repo, "docs/design", app), { recursive: true });
      writeFileSync(join(repo, "docs/design", app, "Bad.dc.html"), BAD_ARTBOARD);
    }
    const run = (env, file = "homeowner") =>
      spawnSync(process.execPath, [fileURLToPath(new URL("./artboard-screenshots.mjs", import.meta.url)), repo, "https://shots.test/"], {
        cwd: repo,
        encoding: "utf8",
        env: { ...process.env, PLAYWRIGHT_DIR, ARTBOARDS: `docs/design/${file}/Bad.dc.html`, BODY: "### pt-BR\n", MEASURE_FAILURES: "", ...env },
      });
    const expected = [
      /homeowner\/Bad\.dc\.html default: color-contrast \(serious\) at \.in-dark/,
      /homeowner\/Bad\.dc\.html default theme=light: color-contrast \(serious\) at \.in-light/,
      /homeowner\/Bad\.dc\.html default: <button> "Salvar" is 40px tall/,
    ];

    const byHand = run({});
    assert.equal(byHand.status, 1, byHand.stderr);
    for (const line of expected) assert.match(byHand.stderr, line);
    // The unnamed button is a serious axe violation too: Revenue's run reports it, so its absence from Homeowner's means the filter, not axe, let it go.
    assert.doesNotMatch(byHand.stderr, /button-name/);
    const revenue = run({}, "revenue");
    assert.equal(revenue.status, 1, revenue.stderr);
    assert.match(revenue.stderr, /revenue\/Bad\.dc\.html default: button-name \(\w+\)/);
    assert.match(byHand.stdout, /auto-artboard-homeowner-bad-default-after\.png/);

    // In CI the failures go to the file the workflow fails on, after it has written the description.
    const inCi = run({ MEASURE_FAILURES: join(repo, "failures.txt") });
    assert.equal(inCi.status, 0, inCi.stderr);
    assert.ok(existsSync(join(repo, "failures.txt")), "no failures file");
    for (const line of expected) assert.match(readFileSync(join(repo, "failures.txt"), "utf8"), line);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});
