// Screenshots the artboards (docs/design/homeowner and revenue) a pull request changes, in each state their props declare,
// and prints the description with them under "### pt-BR": Before (main's copy of the artboard), After, with the changed
// elements outlined in red (element-diff.mjs). A new artboard, or a state main does not declare, shows After only.
// An artboard that fails to render fails the check; a visual difference never does. Each state also fails on a serious or critical
// axe violation, in dark and in light, and a phone artboard on a control under 48px (A11Y_EXEMPT). Those are written to $MEASURE_FAILURES,
// which the workflow fails on once the description is written; without it the script fails itself.
// Usage: ARTBOARDS=<changed files> BODY=<description> PLAYWRIGHT_DIR=<dir with playwright> [BEFORE_DIR=<main's checkout>]
//        node artboard-screenshots.mjs <out dir> <image url prefix>
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";
import { diffElements, measureElements } from "./element-diff.mjs";
import { outline, pairsMarkdown, PHONE_CSS, reportMeasureFailures, shootArtboard } from "./artboards.mjs";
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

/** Artboards ("<app>/<file>" -> ticket) that fail axe or the touch size today and are waiting for a design ticket. It may only shrink: an entry with nothing left to fail fails. */
export const A11Y_EXEMPT = {
  "homeowner/AccountSheet.dc.html": "#TICKET-B",
  "homeowner/AppearanceSheet.dc.html": "#TICKET-B",
  "homeowner/BaselineSheet.dc.html": "#TICKET-B",
  "homeowner/CatalogQuestions.dc.html": "#TICKET-B",
  "homeowner/CatalogReview.dc.html": "#TICKET-B",
  "homeowner/ChoreSheet.dc.html": "#TICKET-B",
  "homeowner/Chores.dc.html": "#TICKET-B",
  "homeowner/ChoresEmpty.dc.html": "#TICKET-B",
  "homeowner/Confirm.dc.html": "#TICKET-A",
  "homeowner/EditCompletionPair.dc.html": "#TICKET-B",
  "homeowner/EditCompletionSheet.dc.html": "#TICKET-B",
  "homeowner/EntryFlow.dc.html": "#TICKET-A",
  "homeowner/ForgotPassword.dc.html": "#TICKET-A",
  "homeowner/ForgotPasswordEmail.dc.html": "#TICKET-A",
  "homeowner/HistoryEmpty.dc.html": "#TICKET-B",
  "homeowner/HistoryFiltered.dc.html": "#TICKET-B",
  "homeowner/HistoryFilteredEmpty.dc.html": "#TICKET-B",
  "homeowner/HistorySheet.dc.html": "#TICKET-B",
  "homeowner/HistoryToast.dc.html": "#TICKET-B",
  "homeowner/HomeSettings.dc.html": "#TICKET-B",
  "homeowner/InviteRating.dc.html": "#TICKET-B",
  "homeowner/InviteSheet.dc.html": "#TICKET-B",
  "homeowner/LeaveDialog.dc.html": "#TICKET-B",
  "homeowner/Main.dc.html": "#TICKET-B",
  "homeowner/Me.dc.html": "#TICKET-B",
  "homeowner/MeInsights.dc.html": "#TICKET-B",
  "homeowner/NameEdit.dc.html": "#TICKET-B",
  "homeowner/NoHome.dc.html": "#TICKET-B",
  "homeowner/OnboardBaseline.dc.html": "#TICKET-B",
  "homeowner/OnboardHome.dc.html": "#TICKET-B",
  "homeowner/OnboardPreferences.dc.html": "#TICKET-B",
  "homeowner/OnboardReminders.dc.html": "#TICKET-B",
  "homeowner/OnboardRestrictions.dc.html": "#TICKET-B",
  "homeowner/Parts.dc.html": "#TICKET-B",
  "homeowner/PreferencesSheet.dc.html": "#TICKET-B",
  "homeowner/RankUp.dc.html": "#TICKET-B",
  "homeowner/Ranking.dc.html": "#TICKET-B",
  "homeowner/RestrictionsSheet.dc.html": "#TICKET-B",
  "homeowner/SignIn.dc.html": "#TICKET-A",
  "homeowner/SignUp.dc.html": "#TICKET-A",
  "homeowner/TaskSheet.dc.html": "#TICKET-B",
  "homeowner/TierChip.dc.html": "#TICKET-B",
  "homeowner/TierSheet.dc.html": "#TICKET-B",
  "homeowner/Tiers.dc.html": "#TICKET-B",
  "homeowner/TodayDone.dc.html": "#TICKET-B",
  "homeowner/TodayInsight.dc.html": "#TICKET-B",
  "homeowner/TodayOffline.dc.html": "#TICKET-B",
  "homeowner/VoiceSheet.dc.html": "#TICKET-B",
  "revenue/Accounts.dc.html": "#TICKET-C",
  "revenue/EntryFlow.dc.html": "#TICKET-A",
  "revenue/Main.dc.html": "#TICKET-C",
  "revenue/MobileAddReceipt.dc.html": "#TICKET-C",
  "revenue/MobileBillsList.dc.html": "#TICKET-C",
  "revenue/MobileCardBills.dc.html": "#TICKET-C",
  "revenue/MobileCategories.dc.html": "#TICKET-C",
  "revenue/MobileChat.dc.html": "#TICKET-C",
  "revenue/MobileConfirm.dc.html": "#TICKET-A",
  "revenue/MobileForgotPassword.dc.html": "#TICKET-A",
  "revenue/MobileForgotPasswordEmail.dc.html": "#TICKET-A",
  "revenue/MobileGoals.dc.html": "#TICKET-C",
  "revenue/MobileMore.dc.html": "#TICKET-C",
  "revenue/MobileNetWorth.dc.html": "#TICKET-C",
  "revenue/MobileOverview.dc.html": "#TICKET-C",
  "revenue/MobilePantry.dc.html": "#TICKET-C",
  "revenue/MobilePantryItem.dc.html": "#TICKET-C",
  "revenue/MobilePlan.dc.html": "#TICKET-C",
  "revenue/MobileProjection.dc.html": "#TICKET-C",
  "revenue/MobileSettings.dc.html": "#TICKET-C",
  "revenue/MobileShoppingList.dc.html": "#TICKET-C",
  "revenue/MobileSignIn.dc.html": "#TICKET-A",
  "revenue/MobileSignUp.dc.html": "#TICKET-A",
  "revenue/MobileSources.dc.html": "#TICKET-C",
  "revenue/MobileTransactions.dc.html": "#TICKET-C",
  "revenue/Pantry.dc.html": "#TICKET-C",
  "revenue/Transactions.dc.html": "#TICKET-C",
};

/** The failures of the checked states ({artboard, caption, axe?, small?}): one per serious or critical axe violation and per small control. An exempt artboard gives none, and is told to leave the list when no state of it has any. */
export function a11yFailures(checked, exempt) {
  const byArtboard = new Map();
  for (const { artboard, caption, axe = [], small = [] } of checked) {
    const at = `${artboard} ${caption}:`;
    byArtboard.set(artboard, [
      ...(byArtboard.get(artboard) ?? []),
      ...axe.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${at} ${v.id} (${v.impact}) at ${v.targets[0]}`),
      ...small.map((t) => `${at} ${t.description} is ${t.height}px tall; Bedrock's minimum on phones is 48px`),
    ]);
  }
  return [...byArtboard].flatMap(([artboard, failures]) => {
    if (!(artboard in exempt)) return failures;
    if (!failures.length) return [`${artboard}: passes axe and the touch size, remove it from A11Y_EXEMPT`];
    for (const f of failures) console.error(`warning (exempt, ${exempt[artboard]}): ${f}`);
    return [];
  });
}

const PHONE_MAX_WIDTH = 768; // bp-tablet
/** What Bedrock draws under 48px on a phone (docs/design/bedrock/README.md:39,41). Checkbox and radio boxes are not measured at all (components/Checkbox/README.md:6). */
export const SMALL_BY_DESIGN = [
  ".br-stepper__btn", // 40px with a 48px hit area, components/Stepper/README.md:6
  ".br-listrow .br-iconbtn, .hm-item .br-iconbtn", // icons inside dense rows, README.md:41
  ".br-sidebar *", // desktop only (components/Sidebar/README.md:4), its own artboard is narrower than a phone
].join(", ");

/** The box that draws a control, whose height is the one measured: a field's input (components/Input/README.md) and a segmented control's button (README.md:41). */
const DRAWN_BOX = { input: ".br-input, .br-search__box", button: ".br-seg" };

/** Runs in the page: the visible controls under 48px, as {description, height}. Uses nothing outside itself. */
function measureSmall([exceptions, boxes]) {
  const controls = "button, a[href], input:not([type=checkbox], [type=radio], [type=hidden]), select, textarea, [role=button], [role=tab], [role=radio], [role=switch], [role=option], [role=menuitem]";
  return [...document.querySelectorAll(controls)]
    .filter((el) => el.checkVisibility({ visibilityProperty: true }) && !el.matches(exceptions))
    .map((control) => [control, (boxes[control.localName] && control.closest(boxes[control.localName])) || control])
    .map(([control, el]) => ({
      description: `<${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}${[...el.classList].slice(0, 2).map((c) => `.${c}`).join("")}> "${(control.textContent ?? "").trim().slice(0, 30)}"`,
      height: Math.round(el.getBoundingClientRect().height * 10) / 10,
    }))
    .filter((t) => t.height < 47.5);
}

/** The controls of the rendered artboard under Bedrock's minimum; a desktop artboard has none, its hit areas are added in code. */
export async function smallControls(page, viewport) {
  return viewport.width < PHONE_MAX_WIDTH ? page.evaluate(measureSmall, [SMALL_BY_DESIGN, DRAWN_BOX]) : [];
}

/** Runs axe on the rendered page: its violations as {id, impact, targets}. */
async function axeViolations(page, path) {
  await page.addScriptTag({ path });
  const { violations } = await page.evaluate(() => window.axe.run(document, { resultTypes: ["violations"] }));
  return violations.map((v) => ({ id: v.id, impact: v.impact, targets: v.nodes.map((n) => n.target.flat().join(" ")) }));
}

async function main([outDir, prefix]) {
  const fromPlaywrightDir = createRequire(join(process.env.PLAYWRIGHT_DIR, "noop.js"));
  const { chromium } = fromPlaywrightDir("playwright");
  const axePath = fromPlaywrightDir.resolve("axe-core/axe.min.js");
  const { BEFORE_DIR } = process.env;
  const browser = await chromium.launch();
  const context = await browser.newContext({ locale: "pt-BR", colorScheme: "dark", reducedMotion: "reduce", deviceScaleFactor: 1 });
  const rows = [];
  const checked = [];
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
      const render = async (path, opened) => {
        const page = await context.newPage();
        await shootArtboard(page, dir, name, viewport, path, css, { query: opened }).catch((error) => {
          throw new Error(`${error.message} (${state.caption})`);
        });
        return page;
      };
      const after = await render(join(outDir, `${base}-after.png`), query);
      // Before the outlines: they are boxes over the page, and would be scanned.
      const artboard = `${app}/${name}`;
      checked.push({ artboard, caption: state.caption, axe: await axeViolations(after, axePath), small: await smallControls(after, viewport) });
      if ("theme" in declared) {
        const light = await render(null, queryOf(declared, { overrides: { ...state.overrides, theme: "light" } }));
        checked.push({ artboard, caption: `${state.caption} theme=light`, axe: await axeViolations(light, axePath) });
        await light.close();
      }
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
  const failures = a11yFailures(checked, A11Y_EXEMPT);
  if (failures.length && !process.env.MEASURE_FAILURES) throw new Error(`Accessibility failures:\n${failures.join("\n")}`);
  reportMeasureFailures(failures);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2));
