import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, resolve } from "node:path";
import { diffElements, measureElements } from "../../../.github/scripts/element-diff.mjs";
import { compareBoxes, outline, measureBoxes, measureOverflow, overflowOf, PHONE_CSS, roleSelectors, shootArtboard } from "../../../.github/scripts/artboards.mjs";
import type { BrowserContext, Page } from "@playwright/test";
import { apiBaseUrl, cognitoClientId, cognitoRegion, passwordPolicy } from "../env";
import { expect, test } from "../fixtures";
import { hold } from "../mocks/hold";
import { createFakeApi, initialState, json, type FakeApi } from "../mocks/api";
import { createFakeCognito } from "../mocks/cognito";
import { createRouter } from "../mocks/router";
import { withoutBoot } from "../mocks/handlers/boot";
import { catalogHandlers } from "../mocks/handlers/catalog";
import { signedInHandlers } from "../mocks/handlers/signedIn";
import { onboardingHandlers } from "../mocks/handlers/onboarding";
import { homeHandlers } from "../mocks/handlers/home";
import { tasksHandlers } from "../mocks/handlers/tasks";
import { seedSession } from "../mocks/session";
import { RESIDENT_EMAIL } from "../mocks/sampleHome";
import { pairsHome } from "./data";
import { OPENERS } from "./openers";
import { AXE_EXEMPT, captionOf, changedArtboards, OVERFLOW_EXEMPT, SCREENS, type Entry, type Screen } from "./screens";

// The design pairs: each selected artboard's screen in the app (pt-BR, dark, 390px, against the e2e fakes) beside the
// artboard itself and, when PAIRS_BEFORE_URL serves main's build, beside main's screen (Before, After, Artboard). Run by the ui-screenshots check (.github/scripts/web-screenshots.mjs reads what this writes), or by
// hand: `npm run build:e2e && PAIRS_ALL=1 npx playwright test -c playwright.pairs.config.ts`.
// PAIRS_ALL=1 shoots every artboard; otherwise CHANGED holds the pull request's changed files, one per line.
// PAIRS_BEFORE_URL and PAIRS_BEFORE_DIR are main's preview server and its checkout; unset, only After and Artboard are shot.
// Main's screen is measured too (beforeMeasure, against this pull request's artboard), so web-screenshots.mjs can tell a difference main already has from a new one (ADR 0037).
// PAIRS_OUT is where the PNGs go, PAIRS_RESULTS where one JSON per artboard goes (the rows of the description).

const OUT = resolve(process.env["PAIRS_OUT"] ?? "pairs-out");
const RESULTS = resolve(process.env["PAIRS_RESULTS"] ?? "pairs-results");
const ARTBOARDS = fileURLToPath(new URL("../../../docs/design/homeowner/", import.meta.url));
const VIEWPORT = { width: 390, height: 844 };
const kebab = (name: string) => name.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();

const BEFORE_URL = process.env["PAIRS_BEFORE_URL"];
const BEFORE_DIR = process.env["PAIRS_BEFORE_DIR"];
// Main's map says which artboards exist there: a name it lacks (or marks `none`) is a new screen, with no Before.
const mainScreens: Record<string, Entry> | null = BEFORE_URL && BEFORE_DIR ? ((await import(pathToFileURL(join(BEFORE_DIR, "web/e2e/pairs/screens.ts")).href)) as { SCREENS: Record<string, Entry> }).SCREENS : null;

// One set of options for After (test.use) and Before (its own context), so the two cannot drift.
const CONTEXT_OPTIONS = { locale: "pt-BR", colorScheme: "dark", viewport: VIEWPORT, deviceScaleFactor: 1, reducedMotion: "reduce", timezoneId: "America/Sao_Paulo", serviceWorkers: "block" } as const;

const names = process.env["PAIRS_ALL"] ? Object.keys(SCREENS) : changedArtboards((process.env["CHANGED"] ?? "").split("\n").filter(Boolean));

mkdirSync(OUT, { recursive: true });
mkdirSync(RESULTS, { recursive: true });

/** Prepares and opens one screen the way the pair needs it: the fakes for its data, the clock, the session, the load and the opener. After and Before both go through it, so a difference is the code's. Returns the held read of the `loading` state, to release when the shot is done. */
async function openScreen(name: string, entry: Screen, page: Page, context: BrowserContext, fakeApi: FakeApi, baseURL: string): Promise<{ release(): void } | null> {
  const data = entry.data ?? "default";
  // The fake plans 2030-01-15, so the app's clock reads that day too.
  await page.clock.setFixedTime(new Date("2030-01-15T10:30:00-03:00"));
  // A speech recognition that listens to nothing, so the microphone is in Today's header as on the artboards.
  await page.addInitScript(() => {
    const idle = class { lang = ""; start() {} stop() {} abort() {} };
    Object.assign(window, { SpeechRecognition: idle, webkitSpeechRecognition: idle });
  });
  // Chromium keeps its own navigator.platform under a user agent override, and the app reads the platform to tell an iPhone.
  if (entry.userAgent?.includes("iPhone")) await page.addInitScript(() => Object.defineProperty(navigator, "platform", { get: () => "iPhone" }));
  if (data !== "signed-out" && data !== "signed-out-invite") await seedSession(page, { email: RESIDENT_EMAIL });
  if (data === "onboarding") {
    fakeApi.use(onboardingHandlers);
    fakeApi.use(homeHandlers);
  } else if (data === "signed-out" || data === "signed-out-invite") {
    // Nothing signed in answers.
  } else {
    fakeApi.use(signedInHandlers);
    fakeApi.use(catalogHandlers);
    fakeApi.use(tasksHandlers);
  }
  if (data.startsWith("invite") || data === "signed-out-invite") {
    fakeApi.on("GET /invites/abc123", () => json(200, { valid: true, expiresAt: "2030-01-22T03:00:00Z" }));
    fakeApi.on("GET /home/chores/settings", () => json(200, { residents: [{ you: true, chores: {} }] }));
    fakeApi.on("POST /invites/abc123/accept", (_, state) => json(200, state.home));
  }

  // The join prompt is drawn over a Today that is still loading. The Shell takes the Home from GET /boot before the
  // lazy prompt asks for it again, so the prompt's own read can answer something else.
  const prompt = data.startsWith("invite-");
  if (prompt) fakeApi.on("GET /boot", (_, state) => json(200, { sections: { "/home": { status: 200, body: state.home } } }));
  if (data === "invite-no-home") fakeApi.on("GET /home", () => json(404, { error: "no home" }));
  if (data === "invite-error") fakeApi.on("GET /home", () => json(500, { error: "internal error" }));
  if (data === "invite-offline") await page.route(`${apiBaseUrl}/home`, (route) => route.abort("internetdisconnected"));
  if (data === "invite-loading") void page.route(`${apiBaseUrl}/home`, () => {});

  // The plan comes with GET /boot, which the fake answers from inside: without it the app asks /home/day-plan, which can be held.
  if (data === "loading") fakeApi.use(withoutBoot);
  const held = data === "loading" ? hold(page, /\/home\/day-plan/) : data === "insights-loading" ? hold(page, /\/home\/insights/) : data === "ranking-loading" ? hold(page, /\/ranking$/) : prompt ? hold(page, /\/home\/day-plan/) : null;
  await page.goto(new URL(entry.path, baseURL).toString(), { waitUntil: "load" });
  if (held) {
    // The skeleton is the state: shoot it before the read is released.
    await page.locator("[data-skeleton]").first().waitFor();
  } else {
    await page.waitForLoadState("networkidle");
    if (data === "offline" || data === "insight-offline") {
      await context.setOffline(true);
      // The fake answers in the browser's route layer, which offline emulation does not stop: fail the plan read the way a lost network does.
      await page.route(/\/home\/day-plan/, (route) => route.abort("internetdisconnected"));
      // A refocus makes TanStack Query read again; resume until a read goes out and fails (as data-layer.spec.ts does).
      await expect(async () => {
        const failed = page.waitForEvent("requestfailed", { predicate: (request) => /\/home\/day-plan/.test(request.url()), timeout: 500 });
        await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange", { bubbles: true })));
        await failed;
      }).toPass({ timeout: 10_000 });
      if (await page.evaluate(() => navigator.onLine)) throw new Error(`${name}: the page still reads navigator.onLine`);
    }
  }
  // The creator's walk counts five screens, also after a reload: a wrong count would make a wrong picture.
  if (data === "onboarding") await expect(page.locator('[data-slot="step-indicator"]')).toContainText("de 5");
  if (entry.state) {
    try {
      await OPENERS[entry.state](page);
    } catch (error) {
      throw new Error(`${name}: opening "${entry.state}" failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  // The held read keeps the network busy for good.
  if (!held) await page.waitForLoadState("networkidle").catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  // A dialog focuses its title on open: drop the focus ring from the picture.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  return held;
}

test.use(CONTEXT_OPTIONS);

// An artboard is shot once, and once more for each of its `views` (the artboard's `view` prop), which is how a Sheet's steps get a pair each.
const jobs = names.flatMap((name) => {
  const screen = SCREENS[name];
  if (!screen || "none" in screen) return [];
  return [{ name, label: name, entry: screen, view: undefined as string | undefined }, ...Object.entries(screen.views ?? {}).map(([view, state]) => ({ name, label: `${name}-${view}`, entry: { ...screen, ...state }, view }))];
});

for (const { name, label, entry, view } of jobs) {
  const data = entry.data ?? "default";

  test.describe(label, () => {
    test.use({ fakeState: pairsHome(data, entry.stored), ...(entry.userAgent ? { userAgent: entry.userAgent } : {}) });

    // The Cognito fake answers the Forgot password opener; the other screens never call it.
    test("pair", async ({ page, baseURL, fakeApi, context, browser, fakeCognito: _ }) => {
      const held = await openScreen(label, entry, page, context, fakeApi, baseURL!);

      const base = `auto-web-${kebab(label)}-mobile`;
      const appBoxes = await page.evaluate(measureBoxes, roleSelectors("app"));
      const message = overflowOf(name, await page.evaluate(measureOverflow));
      // A Sheet or Dialog is fixed to the viewport, so it is shot at phone height, as its artboard is; a page is shot whole.
      if (!entry.state) await page.setViewportSize({ ...VIEWPORT, height: await page.evaluate(() => document.documentElement.scrollHeight) });
      await page.screenshot({ path: join(OUT, `${base}-app.png`), animations: "disabled" });
      // After the opener, so an open Sheet or Dialog is scanned; after the shot, so the picture is unchanged.
      await page.addScriptTag({ path: fileURLToPath(import.meta.resolve("axe-core/axe.min.js")) });
      const axeResults = await page.evaluate(() => (window as unknown as { axe: { run(c: Document, o: object): Promise<{ violations: { id: string; impact: string | null; nodes: { target: unknown[] }[] }[] }> } }).axe.run(document, { resultTypes: ["violations"] }));
      const axe = axeResults.violations.map((v) => ({ id: v.id, impact: v.impact, targets: v.nodes.map((n) => n.target.flat().join(" ")) }));
      // Role queries skip what assistive technology skips. An open Sheet, Dialog or menu hides what is behind it on purpose, so the hidden headings count too.
      const open = page.getByRole("dialog").or(page.getByRole("alertdialog")).or(page.getByRole("menu"));
      const includeHidden = (await open.count()) > 0;
      const inDialog = await page.getByRole("dialog", { includeHidden }).or(page.getByRole("alertdialog", { includeHidden })).getByRole("heading", { level: 1, includeHidden }).count();
      const h1 = { count: (await page.getByRole("heading", { level: 1, includeHidden }).count()) - inDialog, inDialog };

      // Before and After, with the changed elements outlined. Last, after every check of the clean page above.
      let before: string | null | undefined;
      let note: string | undefined;
      let beforeBoxes: Awaited<ReturnType<typeof measureBoxes>> | undefined;
      if (BEFORE_URL) {
        const onMain = mainScreens?.[name];
        if (!onMain || "none" in onMain) {
          before = null;
          note = "new screen";
        } else {
          const beforeContext = await browser.newContext({ ...CONTEXT_OPTIONS, ...(entry.userAgent ? { userAgent: entry.userAgent } : {}) });
          const router = createRouter();
          let beforeHeld: { release(): void } | null = null;
          try {
            const beforePage = await beforeContext.newPage();
            // Bounded, so a state main cannot open throws into the catch below instead of using up the test's 60s.
            beforePage.setDefaultTimeout(10_000);
            await router.install(beforePage, BEFORE_URL);
            const beforeApi = createFakeApi({ baseUrl: apiBaseUrl, state: { ...initialState(), ...structuredClone(pairsHome(data, entry.stored)) } });
            router.add(beforeApi);
            router.add(createFakeCognito({ region: cognitoRegion, clientId: cognitoClientId, policy: passwordPolicy }));
            beforeHeld = await openScreen(label, entry, beforePage, beforeContext, beforeApi, BEFORE_URL);
            // Measured before the viewport grows, like After's boxes.
            beforeBoxes = await beforePage.evaluate(measureBoxes, roleSelectors("app"));
            if (!entry.state) await beforePage.setViewportSize({ ...VIEWPORT, height: await beforePage.evaluate(() => document.documentElement.scrollHeight) });
            const diff = diffElements(await beforePage.evaluate(measureElements), await page.evaluate(measureElements));
            await outline(beforePage, [...diff.changed.map((c) => c.before), ...diff.removed]);
            await outline(page, [...diff.changed.map((c) => c.after), ...diff.added]);
            await beforePage.screenshot({ path: join(OUT, `${base}-before.png`), animations: "disabled" });
            await page.screenshot({ path: join(OUT, `${base}-after.png`), animations: "disabled" });
            before = `${base}-before.png`;
          } catch (error) {
            before = null;
            note = "state not on main";
            console.error(`${label}: ${note}: ${error instanceof Error ? error.message : String(error)}`);
          } finally {
            beforeHeld?.release();
            // Requests main made that the fakes do not cover: harness drift, shown in the picture and never a failure.
            for (const request of router.takeUnmocked()) console.error(`${label}: main made a request no fake covers: ${request.method} ${request.url}`);
            await beforeContext.close();
          }
        }
      }
      held?.release();

      const shown = view ?? entry.view;
      const designPage = await context.newPage();
      await shootArtboard(designPage, ARTBOARDS, `${name}.dc.html`, VIEWPORT, join(OUT, `${base}-design.png`), PHONE_CSS.homeowner, entry.props ? { query: `?${entry.props}` } : shown ? { query: `?view=${shown}` } : {});
      const designBoxes = await designPage.evaluate(measureBoxes, roleSelectors("design"));
      await designPage.close();
      // The raw boxes land beside the PNGs, to read a gap by hand (the check's table has the differences).
      writeFileSync(join(OUT, `${base}-measure.json`), JSON.stringify({ app: appBoxes, design: designBoxes }));

      const row = { artboard: label, route: entry.path, app: `${base}-app.png`, before, after: before ? `${base}-after.png` : `${base}-app.png`, note, caption: view ? `view=${view} · ${captionOf(entry)}` : captionOf(entry), design: `${base}-design.png`, measure: compareBoxes(appBoxes, designBoxes), beforeMeasure: before && beforeBoxes ? compareBoxes(beforeBoxes, designBoxes) : undefined, overflow: message, exempt: message !== null && OVERFLOW_EXEMPT.has(name), axe, axeExempt: AXE_EXEMPT.has(name), h1 };
      writeFileSync(join(RESULTS, `${kebab(label)}.json`), JSON.stringify(row));
    });
  });
}
