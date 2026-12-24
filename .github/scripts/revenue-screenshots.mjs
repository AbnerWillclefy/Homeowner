// Screenshots the Revenue screens a pull request changes, in pt-BR and dark theme at phone and desktop width,
// against revenue-fake-api.mjs, and prints the description with them under "### Mobile" and "### Desktop":
// Before (main's build, answered by the same fake), After and the artboard, with the changed elements outlined in red
// on Before and After (element-diff.mjs). A route main has no artboard for is new: After and Artboard only. A route
// main fails to open says "state not on main". A measured difference over 4px that is new or worse than on main (measureFailures, ADR 0037) is written to $MEASURE_FAILURES for the workflow to fail on after the description is written; a visual one never fails the check.
// Revenue's signed-out screens (sign-in, forgot password, no-access, sign-up, confirm, account created) have no URL, so STATES names a pseudo-route
// for each, with whether a session is seeded and the clicks that reach it; every other route is shot signed in.
// Usage: CHANGED=<files> BODY=<description> BASE_URL=<Revenue preview> API_URL=<the build's VITE_API_URL>
//        PLAYWRIGHT_DIR=<dir with playwright> [BEFORE_URL=<main's preview> BEFORE_DIR=<main's checkout>]
//        node revenue-screenshots.mjs <out dir> <image url prefix>
// Without BEFORE_URL and BEFORE_DIR it shoots After and Artboard only.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { diffElements, measureElements } from "./element-diff.mjs";
import { compareBoxes, MEASURE_EXEMPT, measureFailures, outline, PHONE_CSS, measureBoxes, measureOverflow, overflowOf, pairsMarkdown, reportMeasureFailures, roleSelectors, shootArtboard } from "./artboards.mjs";
import { withScreenshots } from "./bedrock-screenshots.mjs";
import { DESCRIPTION_LIMIT, MARGIN } from "./web-screenshots.mjs";
import { answer, cognitoAnswer, TODAY } from "./revenue-fake-api.mjs";

export const widths = [
  { heading: "Mobile", viewport: { width: 375, height: 844 } },
  { heading: "Desktop", viewport: { width: 1440, height: 900 } },
];
export const TIMEZONE = "America/Sao_Paulo";
/** The instant every page runs at: midday in São Paulo on the fake's TODAY, so no zone puts it on another date. */
export const FIXED_TIME = `${TODAY}T12:00:00-03:00`;

const ARTBOARD_DIR = fileURLToPath(new URL("../../docs/design/revenue/", import.meta.url));

const dc = (mobile, desktop) => ({ Mobile: mobile && `${mobile}.dc.html`, Desktop: desktop && `${desktop}.dc.html` });
/** The artboard file of each route and width, null when the design has none (docs/design/revenue/README.md). Every route of the app has an entry. */
export const ARTBOARDS = {
  "/": dc("MobileOverview", "Main"),
  "/transactions": dc("MobileTransactions", "Transactions"),
  "/bills": dc("MobileBillsList", "Bills"),
  "/card-bills": dc("MobileCardBills", "CardBills"),
  "/categories": dc("MobileCategories", "Categories"),
  "/categories/:category": dc(null, null),
  "/goals": dc("MobileGoals", "Goals"),
  "/net-worth": dc("MobileNetWorth", "NetWorth"),
  "/projection": dc("MobileProjection", "Projection"),
  "/sources": dc("MobileSources", "Accounts"),
  "/pantry": dc("MobilePantry", "Pantry"),
  "/pantry/list": dc("MobileShoppingList", "ShoppingList"),
  "/chat": dc("MobileChat", "Chat"),
  "/settings": dc("MobileSettings", "Settings"),
  "/plan": dc("MobilePlan", null),
  "/more": dc("MobileMore", null),
  "/onboarding": dc(null, "Onboarding"),
  // Signed-out states, not URLs (STATES).
  "/sign-in": dc("MobileSignIn", "SignIn"),
  "/forgot-password": dc("MobileForgotPasswordEmail", "ForgotPasswordEmail"),
  "/forgot-password/code": dc("MobileForgotPassword", "ForgotPassword"),
  "/sign-up": dc("MobileSignUp", "SignUp"),
  "/confirm": dc("MobileConfirm", "Confirm"),
  "/sign-up/done": dc("MobileSignUpDone", "SignUpDone"),
  "/no-access": dc("MobileNoAccess", "NoAccess"),
};

/** The pt-BR text of a catalog key, read from the source so a reworded label does not break an opener. Each build is opened with its own catalog (`catalog`): main's labels differ from the pull request's when it rewords one. */
const CATALOG = readFileSync(new URL("../../revenue/src/shared/i18n/catalogs.ts", import.meta.url), "utf8");
export function ptBR(key, catalog = CATALOG) {
  const found = catalog.match(new RegExp(`^\\s*"${key.replace(/\./g, "\\.")}":\\s*"((?:[^"\\\\]|\\\\.)*)"`, "m"));
  if (!found) throw new Error(`No pt-BR text for ${key} in revenue/src/shared/i18n/catalogs.ts`);
  return found[1];
}

/** Thrown by an opener whose first control is not on the page: the state does not exist in this build. */
export class Missing extends Error {}
const press = async (page, name) => {
  const button = page.getByRole("button", { name, exact: true });
  if ((await button.count()) === 0) throw new Missing(`no "${name}" button`);
  await button.click();
};
const submitWith = async (page, fields, name) => {
  for (const [label, value] of fields) await page.getByLabel(label, { exact: true }).fill(value);
  await press(page, name);
};
const EMAIL = "ana@example.com";
/** Waits for a field of the step an opener reaches: a click does not reset `networkidle`, so a load state would return before the step renders. */
const field = (page, label) => page.getByLabel(label, { exact: true }).waitFor();
/** The first of `keys` the catalog has: a label that was renamed still opens main's screen. */
const anyOf = (text, ...keys) => { for (const key of keys) try { return text(key); } catch { /* try the next */ } throw new Error(`No pt-BR text for ${keys.join(" or ")}`); };
const toForgot = async (page, text) => { await press(page, text("signIn.forgot")); await field(page, text("forgot.email")); };
const PASSWORD = "Senha-Forte-123";
const toSignUp = async (page, text) => { await press(page, text("signIn.createAccount")); await field(page, text("signUp.email")); };
const toConfirm = async (page, text) => {
  await toSignUp(page, text);
  await submitWith(page, [[text("signUp.email"), EMAIL], [text("signUp.password"), PASSWORD], [text("auth.confirmPassword"), PASSWORD]], text("signUp.submit"));
  await field(page, text("auth.code"));
};
const toDone = async (page, text) => {
  await toConfirm(page, text);
  await submitWith(page, [[text("auth.code"), "123456"]], text("confirm.submit"));
  await page.getByRole("button", { name: text("signUpDone.submit"), exact: true }).waitFor();
};

/** The screens with no URL of their own: whether a session is seeded, how to reach each from `/`, and an API path that answers 403 (the Gate's no-access). */
export const STATES = {
  "/sign-in": { signedIn: false },
  "/forgot-password": { signedIn: false, open: toForgot },
  "/forgot-password/code": { signedIn: false, open: async (page, text) => { await toForgot(page, text); await submitWith(page, [[text("forgot.email"), EMAIL]], text("forgot.send")); await field(page, anyOf(text, "auth.code", "forgot.code")); } },
  "/sign-up": { signedIn: false, open: toSignUp },
  "/confirm": { signedIn: false, open: toConfirm },
  "/sign-up/done": { signedIn: false, open: toDone },
  "/no-access": { signedIn: true, forbid: "/me/finance" },
};
/** The signed-out states a change under `revenue/src/auth/` or to the card they sit in redraws. */
const SIGNED_OUT = Object.keys(STATES).filter((k) => !STATES[k].signedIn);

/** The 403 for the real request; the CORS preflight goes on to the context's fake, or the fetch fails and the Gate shows its error card, not no-access. */
export const forbid403 = (r) => (r.request().method() === "OPTIONS" ? r.fallback() : r.fulfill({ status: 403, headers: cors, json: { error: "forbidden" } }));

/** Opens `route` on `page`: its URL, or `/` and the clicks of its state. Returns the function that undoes the 403 override, if any. */
export async function openRoute(page, baseUrl, route, apiUrl, text = ptBR) {
  const state = STATES[route];
  const forbidden = state?.forbid && `${apiUrl}${state.forbid}`;
  // A page route wins over the context's fake; it is removed after the shot so the next state sees the normal fake.
  if (forbidden) await page.route(forbidden, forbid403);
  await page.goto(`${baseUrl}${state ? "/" : route}`, { waitUntil: "networkidle" });
  await state?.open?.(page, text);
  return () => (forbidden ? page.unroute(forbidden) : Promise.resolve());
}

/** Screens that live in a domain folder besides its own route: a change to the folder shoots them too. */
const EXTRA_ROUTES = { pantry: ["/pantry/list"] };

/** Routes that overflow the phone today. Each entry is removed by its screen ticket; the list only shrinks (MAX_OVERFLOW_EXEMPT). */
// /goals: its Aporte row ends at 387px; the ticket that reworks the Goals screen removes this entry.
export const OVERFLOW_EXEMPT = new Set(["/goals"]);
export const MAX_OVERFLOW_EXEMPT = 1;

/** True when main has no screen for `route`: it is missing from main's ARTBOARDS (null when main has no such map). Decided before main is opened, because its preview answers any path with index.html. */
export const isNewRoute = (route, mainArtboards) => !mainArtboards || !(route in mainArtboards);

/** The caption of a route's row: the width the heading names. Revenue has one state per route. */
export const captionOf = (viewport) => `${viewport.width}px`;

/** The message of a route that does not expose exactly one h1, null when it does. */
export const headingFailure = (route, width, count) => (count === 1 ? null : `${route} at ${width}px: ${count} h1 exposed, expected exactly one`);

/** The row of one route and width. `before` is the Before image name, `undefined` when main is not built, `null` when there is none (`note` says why). */
export function rowOf({ route, base, prefix, viewport, before, note, artboard, measure }) {
  return {
    route,
    caption: captionOf(viewport),
    before: before ? `${prefix}${before}` : before,
    note,
    after: `${prefix}${base}-${before ? "after" : "app"}.png`,
    design: artboard ? `${prefix}${base}-design.png` : null,
    measure,
  };
}

/** The routes whose domain folder changed (named after the route, see src/app/screens.tsx) and the extra ones of that folder; the Overview when only shared code did. A change to the app frame shoots the tab screens too, one to `auth/` the signed-out states and `/no-access` (both draw `EntryPage`), one to the Gate `/no-access`. */
export function changedScreens(changedFiles) {
  const frame = changedFiles.some((f) => f.startsWith("revenue/src/app/"));
  const domains = new Set(changedFiles.map((f) => f.match(/^revenue\/src\/domains\/([^/]+)\//)?.[1]).filter(Boolean));
  const routes = [...domains].sort().flatMap((d) => [d === "overview" ? "/" : `/${d}`, ...(EXTRA_ROUTES[d] ?? [])]);
  const all = frame ? [...new Set(["/", "/plan", "/more", ...routes])] : routes;
  const auth = changedFiles.some((f) => f.startsWith("revenue/src/auth/"));
  // The Gate's no-access screen is drawn on the same EntryPage as the signed-out ones.
  const extra = [...(auth ? SIGNED_OUT : []), ...(auth || changedFiles.includes("revenue/src/app/Gate.tsx") ? ["/no-access"] : [])];
  return all.length || extra.length ? [...all, ...extra] : ["/"];
}

const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };

/** A context of one set of options for After and Before, so a difference is the code's. Its API and Cognito calls are answered by the fake; the ones it has no answer for go to `unanswered`. A signed-out one is its own context, because an init script cannot be removed. */
async function newContext(browser, viewport, apiUrl, unanswered, signedIn) {
  const context = await browser.newContext({
    locale: "pt-BR", timezoneId: TIMEZONE, colorScheme: "dark", viewport, reducedMotion: "reduce", serviceWorkers: "block",
  });
  // Frozen on the context, so the app and any page opened in it show November 2026 on whatever day this runs; timers still run.
  await context.clock.setFixedTime(FIXED_TIME);
  // Signed in with a token that never needs refreshing, so a signed-in route never calls Cognito.
  // The token carries the artboards' email, which no-access shows as "Conectado como".
  const idToken = `h.${Buffer.from(JSON.stringify({ email: "ana@exemplo.com" })).toString("base64url")}.s`;
  await context.addInitScript(({ seed, idToken }) => {
    if (seed) localStorage.setItem("revenue.session", JSON.stringify({ idToken, refreshToken: "fake", expiresAt: 4102444800000 }));
    localStorage.setItem("revenue.theme", "dark");
    localStorage.setItem("revenue.locale", "pt-BR");
  }, { seed: signedIn, idToken });
  await context.route("https://cognito-idp.*.amazonaws.com/**", (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const target = request.headers()["x-amz-target"] ?? "";
    const found = cognitoAnswer(target);
    if (found === null) unanswered.add(`Cognito ${target}`);
    return route.fulfill({ status: found?.status ?? 404, headers: cors, json: found?.body ?? {} });
  });
  await context.route(`${apiUrl}/**`, (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const found = answer(request.method(), new URL(request.url()), TODAY);
    if (found === null) unanswered.add(`${request.method()} ${new URL(request.url()).pathname}`);
    return route.fulfill({ status: found?.status ?? 404, headers: cors, json: found?.body ?? {} });
  });
  return context;
}

async function main([outDir, prefix]) {
  const { chromium } = createRequire(join(process.env.PLAYWRIGHT_DIR, "noop.js"))("playwright");
  const routes = changedScreens(process.env.CHANGED.split("\n").filter(Boolean));
  const apiUrl = process.env.API_URL;
  const unmocked = new Set();
  // Main's app may call something the pull request's fake no longer serves: logged, never an error.
  const mainUnmocked = new Set();
  const { BEFORE_URL, BEFORE_DIR } = process.env;
  // A missing file on main (a pull request that adds the script's first version) means every route is new.
  const mainArtboards = BEFORE_URL && BEFORE_DIR
    ? await import(pathToFileURL(join(BEFORE_DIR, ".github/scripts/revenue-screenshots.mjs")).href).then((m) => m.ARTBOARDS, () => null)
    : null;
  // Main's openers press main's labels: a pull request that rewords one must still find its button on main.
  const mainCatalog = BEFORE_DIR ? readFileSync(join(BEFORE_DIR, "revenue/src/shared/i18n/catalogs.ts"), "utf8") : CATALOG;
  const beforeText = (key) => ptBR(key, mainCatalog);
  const overflowing = [];
  const headings = [];
  const measureMessages = [];
  const browser = await chromium.launch();
  const images = {};
  for (const { heading, viewport } of widths) {
    images[heading] = [];
    for (const signedIn of [true, false]) {
    const group = routes.filter((r) => (STATES[r]?.signedIn ?? true) === signedIn);
    if (!group.length) continue;
    const context = await newContext(browser, viewport, apiUrl, unmocked, signedIn);
    const page = await context.newPage();
    const beforeContext = BEFORE_URL ? await newContext(browser, viewport, apiUrl, mainUnmocked, signedIn) : null;
    const beforePage = await beforeContext?.newPage();
    // Bounded, so a route main cannot open is reported instead of using up the job's time.
    beforePage?.setDefaultTimeout(10_000);
    let beforeError = null;
    beforePage?.on("pageerror", (error) => (beforeError = error));
    for (const route of group) {
      let restore;
      try {
        restore = await openRoute(page, process.env.BASE_URL, route, apiUrl);
      } catch (error) {
        if (!(error instanceof Missing)) throw error;
        console.error(`skipped: ${route} (not in this build)`);
        continue;
      }
      await page.evaluate(() => document.fonts.ready);
      if (heading === "Mobile") {
        const message = overflowOf(route, await page.evaluate(measureOverflow));
        if (message && OVERFLOW_EXEMPT.has(route)) console.error(`warning (exempt): ${message}`);
        else if (message) overflowing.push(message);
      }
      // Role queries skip what assistive technology skips.
      const heading1 = headingFailure(route, viewport.width, await page.getByRole("heading", { level: 1 }).count());
      if (heading1) headings.push(heading1);
      const base = `auto-revenue${route.replace(/\//g, "-").replace(/-$/, "")}-${heading.toLowerCase()}`;
      // Measured before the viewport grows to the page, like the shot.
      const appBoxes = await page.evaluate(measureBoxes, roleSelectors("app"));
      // A viewport as tall as the page, not fullPage: fixed bars (the tab bar, the sidebar) stay where a person sees them.
      await page.setViewportSize({ ...viewport, height: await page.evaluate(() => document.documentElement.scrollHeight) });
      await page.screenshot({ path: join(outDir, `${base}-app.png`) });
      await page.setViewportSize(viewport);
      const artboard = ARTBOARDS[route]?.[heading];
      let measure;
      let designBoxes;
      if (artboard) {
        // A second page of the same context, so the context's settings reach the artboard too.
        const designPage = await context.newPage();
        await shootArtboard(designPage, ARTBOARD_DIR, artboard, viewport, join(outDir, `${base}-design.png`), heading === "Mobile" ? PHONE_CSS.revenue : "");
        designBoxes = await designPage.evaluate(measureBoxes, roleSelectors("design"));
        await designPage.close();
        // The raw boxes land beside the PNGs, to read a gap by hand (the description's table has the differences).
        writeFileSync(join(outDir, `${base}-measure.json`), JSON.stringify({ app: appBoxes, design: designBoxes }));
        measure = compareBoxes(appBoxes, designBoxes);
      }
      // Before and After with the changed elements outlined. Last, after every check of the clean page above.
      let before;
      let note;
      let restoreBefore;
      let beforeMeasure;
      if (BEFORE_URL) {
        before = null;
        if (isNewRoute(route, mainArtboards)) note = "new screen";
        else {
          try {
            beforeError = null;
            restoreBefore = await openRoute(beforePage, BEFORE_URL, route, apiUrl, beforeText);
            await beforePage.evaluate(() => document.fonts.ready);
            if (beforeError) throw beforeError;
            // Measured before the viewports grow, like After's boxes.
            if (designBoxes) beforeMeasure = compareBoxes(await beforePage.evaluate(measureBoxes, roleSelectors("app")), designBoxes);
            for (const p of [beforePage, page]) await p.setViewportSize({ ...viewport, height: await p.evaluate(() => document.documentElement.scrollHeight) });
            const diff = diffElements(await beforePage.evaluate(measureElements), await page.evaluate(measureElements));
            await outline(beforePage, [...diff.changed.map((c) => c.before), ...diff.removed]);
            await outline(page, [...diff.changed.map((c) => c.after), ...diff.added]);
            await beforePage.screenshot({ path: join(outDir, `${base}-before.png`) });
            await page.screenshot({ path: join(outDir, `${base}-after.png`) });
            before = `${base}-before.png`;
          } catch (error) {
            note = "state not on main";
            console.error(`${route} at ${viewport.width}px: ${note}: ${error.message}`);
          } finally {
            for (const p of [beforePage, page]) await p.setViewportSize(viewport).catch(() => {});
          }
        }
      }
      await restore();
      await restoreBefore?.();
      // No Before (a new route, a state main cannot open, no main build) holds the route to the full rule.
      if (measure) {
        measure = measureFailures(`revenue ${route}`, measure, before ? beforeMeasure : null, MEASURE_EXEMPT, viewport.width);
        measureMessages.push(...measure.failures);
      }
      images[heading].push(rowOf({ route, base, prefix, viewport, before, note, artboard, measure }));
    }
    await beforeContext?.close();
    await context.close();
    }
  }
  await browser.close();
  for (const request of mainUnmocked) console.error(`main made a request no fake answers: ${request}`);
  if (unmocked.size) throw new Error(`No fake answer in .github/scripts/revenue-fake-api.mjs for:\n${[...unmocked].join("\n")}`);
  if (overflowing.length) throw new Error(`Horizontal overflow at ${widths[0].viewport.width}px:\n${overflowing.join("\n")}`);
  if (headings.length) throw new Error(`Page headings (h1):\n${headings.join("\n")}`);
  reportMeasureFailures(measureMessages);
  // GitHub caps a description at 65,536 characters: what is left once the old tables are out, less a margin, shared by both headings.
  const room = (DESCRIPTION_LIMIT - withScreenshots(process.env.BODY, prefix, { Mobile: [], Desktop: [] }).length - MARGIN) / widths.length;
  process.stdout.write(withScreenshots(process.env.BODY, prefix, pairsMarkdown(images, room)));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2));
