// Screenshots the artboards (docs/design/homeowner and revenue) a pull request changes, in each state their props declare,
// and prints the description with them under "### pt-BR": Before (main's copy of the artboard), After, with the changed
// elements outlined in red (element-diff.mjs). A new artboard, or a state main does not declare, shows After only.
// An artboard that fails to render fails the check; a visual difference never does.
// Usage: ARTBOARDS=<changed files> BODY=<description> PLAYWRIGHT_DIR=<dir with playwright> [BEFORE_DIR=<main's checkout>]
//        node artboard-screenshots.mjs <out dir> <image url prefix>
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";
import { diffElements, measureElements } from "./element-diff.mjs";
import { outline, pairsMarkdown, PHONE_CSS, shootArtboard } from "./artboards.mjs";
import { withScreenshots } from "./bedrock-screenshots.mjs";
import { DESCRIPTION_LIMIT, MARGIN } from "./web-screenshots.mjs";

const { parts } = createRequire(import.meta.url)("./dc-runtime.js");
const FALLBACK_VIEWPORT = { width: 390, height: 844 };
/** Props every state keeps at one value, so a change of theme or language is not what a state shows. */
const FIXED = { theme: "dark", locale: "pt-BR" };

/** The states of an artboard from its declared props: the default, then each enum option other than the default and each boolean's opposite, one prop at a time in declaration order. `theme` and `locale` are never varied. Each is {overrides, caption}. */
export function artboardStates(declared) {
  const states = [{ overrides: {}, caption: "default" }];
  for (const [name, prop] of Object.entries(declared)) {
    if (name === "$preview" || name in FIXED) continue;
    const values = prop.editor === "boolean" ? [!prop.default] : prop.editor === "enum" ? prop.options.filter((o) => o !== prop.default) : [];
    for (const value of values) states.push({ overrides: { [name]: value }, caption: `${name}=${value}` });
  }
  return states;
}

/** The query that opens `state`: theme and locale at dark and pt-BR when the artboard declares them, then the overrides. */
export function queryOf(declared, { overrides }) {
  const fixed = Object.entries(FIXED).filter(([name]) => name in declared);
  return `?${new URLSearchParams([...fixed, ...Object.entries(overrides)].map(([k, v]) => [k, String(v)]))}`;
}

/** True when `declared` (main's props) has every prop of the state, with its option when it is an enum: otherwise main would render its default under the state's caption. */
export function declaredOnMain(declared, { overrides }) {
  return Object.entries(overrides).every(([name, value]) => {
    const prop = Object.hasOwn(declared, name) ? declared[name] : null;
    return prop?.editor === "boolean" ? typeof value === "boolean" : prop?.editor === "enum" && prop.options.includes(value);
  });
}

const kebab = (text) => text.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
/** The changed files that are Homeowner or Revenue artboards. */
export const artboardFiles = (files) => files.filter((f) => /^docs\/design\/(homeowner|revenue)\/[^/]+\.dc\.html$/.test(f));

async function main([outDir, prefix]) {
  const { chromium } = createRequire(join(process.env.PLAYWRIGHT_DIR, "noop.js"))("playwright");
  const { BEFORE_DIR } = process.env;
  const browser = await chromium.launch();
  const context = await browser.newContext({ locale: "pt-BR", colorScheme: "dark", reducedMotion: "reduce", deviceScaleFactor: 1 });
  const rows = [];
  for (const file of artboardFiles(process.env.ARTBOARDS.split("\n").filter(Boolean))) {
    const [app, name] = [file.split("/")[2], basename(file)];
    const dir = join("docs/design", app);
    const declared = parts(readFileSync(file, "utf8")).declared;
    const viewport = declared.$preview ?? (console.error(`${file}: no $preview size, using 390 x 844`), FALLBACK_VIEWPORT);
    const css = viewport.width < 600 ? PHONE_CSS[app] : "";
    const mainFile = BEFORE_DIR ? join(BEFORE_DIR, file) : null;
    let mainDeclared = null;
    if (mainFile && existsSync(mainFile)) mainDeclared = (() => { try { return parts(readFileSync(mainFile, "utf8")).declared; } catch { return {}; } })();
    for (const state of artboardStates(declared)) {
      const base = `auto-artboard-${app}-${kebab(name.replace(".dc.html", ""))}-${kebab(state.caption)}`;
      const query = queryOf(declared, state);
      const after = await context.newPage();
      await shootArtboard(after, dir, name, viewport, join(outDir, `${base}-after.png`), css, { query }).catch((error) => {
        throw new Error(`${error.message} (${state.caption})`);
      });
      const row = { route: name.replace(".dc.html", ""), caption: state.caption, after: `${prefix}${base}-after.png` };
      if (BEFORE_DIR) {
        row.before = null;
        if (!mainDeclared) row.note = "new screen";
        else if (!declaredOnMain(mainDeclared, state)) row.note = "state not on main";
        else {
          const before = await context.newPage();
          try {
            await shootArtboard(before, join(BEFORE_DIR, dir), name, viewport, join(outDir, `${base}-before.png`), css, { query, bedrock: join(BEFORE_DIR, "docs/design/bedrock") });
            const diff = diffElements(await before.evaluate(measureElements), await after.evaluate(measureElements));
            // After every measure of the clean pages: the outlines are fixed boxes over the page.
            await outline(before, [...diff.changed.map((c) => c.before), ...diff.removed]);
            await outline(after, [...diff.changed.map((c) => c.after), ...diff.added]);
            await before.screenshot({ path: join(outDir, `${base}-before.png`) });
            await after.screenshot({ path: join(outDir, `${base}-after.png`) });
            row.before = `${prefix}${base}-before.png`;
          } catch (error) {
            row.note = "main did not render";
            console.error(`${file} ${state.caption}: ${row.note}: ${error.message}`);
          }
          await before.close();
        }
      }
      await after.close();
      rows.push(row);
    }
  }
  await browser.close();
  const stale = `${prefix}auto-artboard-`;
  const room = DESCRIPTION_LIMIT - withScreenshots(process.env.BODY, prefix, { "pt-BR": [] }, stale).length - MARGIN;
  process.stdout.write(withScreenshots(process.env.BODY, prefix, pairsMarkdown({ "pt-BR": rows }, room), stale));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2));
