import type { Page } from "@playwright/test";
import { test, expect } from "../fixtures";
import { json } from "../mocks/api";
import { signedInHandlers } from "../mocks/handlers/signedIn";
import { tasksHandlers } from "../mocks/handlers/tasks";
import { RESIDENT_EMAIL, signedInResident } from "../mocks/sampleHome";
import { seedSession } from "../mocks/session";
import { launchApp } from "../pages/launch";

// What this covers, in pt-BR and en-US: an Invite link opened in the app already running on Today (a fragment change,
// no page load) shows the join prompt, again after "not now" or over a dead one, ignores a fragment that is no Invite,
// sends a held Recusar before joining, cannot be dismissed while the join is out, and leaves nothing locked behind
// when it goes, on a phone and on the desktop side panel.

const LOCALES = [
  {
    locale: "pt-BR",
    heading: "Entrar significa sair do seu lar",
    join: "Sair do meu lar e entrar neste",
    stay: "Ficar no meu lar",
    dead: "Este convite já foi usado.",
    expired: "Este convite expirou.",
    unknown: "Este link de convite não é válido.",
    joinNew: "Entrar neste lar",
    refuse: "Recusar Wash the dishes",
    close: "Fechar",
    alreadyHere: "Você já mora neste lar. O convite continua valendo.",
    today: "Hoje",
    dismiss: "Dispensar mensagem",
    homeTab: "Lar",
    proceed: "Continuar",
  },
  {
    locale: "en-US",
    heading: "Joining means leaving your Home",
    join: "Leave my Home and join this one",
    stay: "Stay in my Home",
    dead: "This Invite was already used.",
    expired: "This Invite has expired.",
    unknown: "This Invite link is not valid.",
    joinNew: "Join this Home",
    refuse: "Refuse Wash the dishes",
    close: "Close",
    alreadyHere: "You already live in this Home. The Invite still works.",
    today: "Today",
    dismiss: "Dismiss message",
    homeTab: "Home",
    proceed: "Continue",
  },
] as const;

/** The same-document navigation a tapped link makes: `page.goto` would not prove the page stayed. */
const openLink = (page: Page, fragment: string) =>
  page.evaluate((hash) => {
    location.hash = hash;
  }, fragment);

for (const l of LOCALES) {
  test.describe(l.locale, () => {
    test.use({ locale: l.locale, viewport: { width: 390, height: 844 }, fakeState: signedInResident() });

    test.beforeEach(async ({ page, baseURL, fakeApi }) => {
      fakeApi.use(signedInHandlers);
      fakeApi.use(tasksHandlers);
      await seedSession(page, { email: RESIDENT_EMAIL });
      await launchApp(page, baseURL!);
      await expect(page.getByRole("button", { name: l.refuse })).toBeVisible();
    });

    const prompt = (page: Page) => page.getByRole("dialog", { name: l.heading });

    test("opening a link shows the join prompt and cleans the address, again after it is dismissed", async ({ page }) => {
      await openLink(page, "#invite=abc123");
      await expect(prompt(page)).toBeVisible();
      await expect(page).toHaveURL((url) => url.pathname === "/" && url.hash === "" && !url.href.endsWith("#"));

      await prompt(page).getByRole("button", { name: l.stay }).click();
      await expect(prompt(page)).toHaveCount(0);
      await openLink(page, "#invite=abc123");
      await expect(prompt(page)).toBeVisible();
    });

    test("a link to the Home the Resident lives in is said once, in a Toast", async ({ page, fakeApi }) => {
      fakeApi.on("POST /invites/abc123/accept", () => json(409, { error: "already_here" }));
      await openLink(page, "#invite=abc123");
      await prompt(page).getByRole("button", { name: l.join }).click();
      await expect(prompt(page)).toHaveCount(0);
      const toast = page.locator('[data-slot="toast"]');
      await expect(toast).toContainText(l.alreadyHere);
      // Once Radix's screen reader announcement is gone, the Toast is the only place it is written.
      await expect(page.getByText(l.alreadyHere)).toHaveCount(1);

      await toast.getByRole("button", { name: l.dismiss }).click();
      const tabs = page.getByRole("navigation");
      await tabs.getByRole("link", { name: l.homeTab }).click();
      await tabs.getByRole("link", { name: l.today }).click();
      await expect(page.getByRole("button", { name: l.refuse })).toBeVisible();
      await expect(page.getByText(l.alreadyHere)).toHaveCount(0);

      await page.reload();
      await expect(page.getByRole("button", { name: l.refuse })).toBeVisible();
      await expect(page.getByRole("dialog")).toHaveCount(0);
    });

    test("a Resident of the Invite's own Home is told so, with no warning about leaving", async ({ page, fakeApi }) => {
      fakeApi.on("GET /invites/{token}", () => json(200, { valid: true, expiresAt: "2030-01-22T03:00:00Z", livesHere: true }));
      await openLink(page, "#invite=abc123");
      const sheet = page.getByRole("dialog", { name: l.alreadyHere });
      await expect(sheet.getByRole("button")).toHaveText([l.proceed]);
      await expect(prompt(page)).toHaveCount(0);
      await sheet.getByRole("button", { name: l.proceed }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await page.reload();
      await expect(page.getByRole("button", { name: l.refuse })).toBeVisible();
      await expect(page.getByRole("dialog")).toHaveCount(0);
    });

    test("a second link over a dead one offers to join", async ({ page, fakeApi }) => {
      fakeApi.on("POST /invites/used1/accept", () => json(410, { error: "used" }));
      await openLink(page, "#invite=used1");
      await prompt(page).getByRole("button", { name: l.join }).click();
      await expect(page.getByRole("dialog").getByText(l.dead)).toBeVisible();

      await openLink(page, "#invite=fresh2");
      await expect(prompt(page).getByRole("button", { name: l.join })).toBeVisible();
      await expect(page.getByText(l.dead)).toHaveCount(0);
    });

    for (const [name, status, body, text] of [
      ["a used", 410, { error: "used" }, l.dead],
      ["an expired", 410, { error: "expired" }, l.expired],
      ["an unknown", 404, { error: "not found" }, l.unknown],
    ] as const) {
      for (const lives of [true, false]) {
        test(`${name} link is explained and never offered, ${lives ? "with" : "without"} a Home`, async ({ page, fakeApi }) => {
          fakeApi.override("GET /invites/{token}", json(status, body));
          if (!lives) fakeApi.state.home = null;
          await openLink(page, "#invite=dead1");
          const dialog = page.getByRole("dialog");
          await expect(dialog.getByText(text)).toBeVisible();
          await expect(dialog.getByRole("button", { name: l.join, exact: true })).toHaveCount(0);
          await expect(dialog.getByRole("button", { name: l.joinNew, exact: true })).toHaveCount(0);
          expect(fakeApi.requests.filter((r) => r.path === "/invites/dead1/accept")).toEqual([]);
        });
      }
    }

    test("a link that could not be checked can still be tried", async ({ page, fakeApi }) => {
      fakeApi.override("GET /invites/{token}", json(500, { error: "internal error" }));
      fakeApi.on("POST /invites/abc123/accept", () => json(500, { error: "internal error" }));
      await openLink(page, "#invite=abc123");
      await prompt(page).getByRole("button", { name: l.join }).click();
      await expect.poll(() => fakeApi.requests.filter((r) => r.path === "/invites/abc123/accept")).toHaveLength(1);
    });

    test("a fragment that is no Invite leaves the open prompt as it was", async ({ page, fakeApi }) => {
      fakeApi.on("POST /invites/abc123/accept", () => json(500, { error: "internal error" }));
      // Blocked storage: the token lives only in memory, so re-reading it for a fragment with none would drop it.
      await page.evaluate(() => {
        Storage.prototype.setItem = () => {
          throw new Error("blocked");
        };
      });
      await openLink(page, "#invite=abc123");
      await expect(prompt(page)).toBeVisible();
      await openLink(page, "#invite=a b!");
      await openLink(page, "#other");
      await prompt(page).getByRole("button", { name: l.join }).click();
      // The join still names the first token.
      await expect.poll(() => fakeApi.requests.filter((r) => r.path === "/invites/abc123/accept")).toHaveLength(1);
      await expect(prompt(page)).toBeVisible();
    });

    test("a held Recusar is sent before the join", async ({ page, fakeApi }) => {
      fakeApi.on("POST /invites/abc123/accept", () => json(500, { error: "internal error" }));
      await page.getByRole("button", { name: l.refuse }).click();
      await openLink(page, "#invite=abc123");
      await expect(prompt(page)).toBeVisible();
      const writes = () => fakeApi.requests.filter((r) => r.method === "POST" && /\/(refuse|accept)$/.test(r.path)).map((r) => r.path.split("/").pop());
      expect(writes()).toEqual([]);
      // By keyboard: the undo Toast sits over the button until it is dealt with, as over any Sheet's footer.
      await prompt(page).getByRole("button", { name: l.join }).press("Enter");
      await expect.poll(writes).toEqual(["refuse", "accept"]);
    });

    test("the prompt opens over a Task Sheet and dismissing it leaves the Sheet", async ({ page }) => {
      await page.getByRole("button", { name: /^Take out the trash\./ }).click();
      const sheet = page.getByRole("dialog", { name: "Take out the trash" });
      await expect(sheet).toBeVisible();
      await openLink(page, "#invite=abc123");
      await prompt(page).getByRole("button", { name: l.stay }).click();
      await expect(prompt(page)).toHaveCount(0);
      await expect(sheet).toBeVisible();
      await sheet.getByRole("button", { name: l.close }).click();
      await expect(sheet).toHaveCount(0);
    });
  });
}

/** What a modal leaves on the page when it goes away wrong: no clicks, no scroll, or focus on a node that is gone. */
const leftBehind = (page: Page) =>
  page.evaluate(() => ({
    pointerEvents: getComputedStyle(document.body).pointerEvents,
    overflow: getComputedStyle(document.body).overflow,
    position: getComputedStyle(document.body).position,
    focusInPage: document.activeElement?.isConnected === true,
  }));
const FREE = { pointerEvents: "auto", overflow: "visible", position: "static", focusInPage: true };

for (const [device, viewport] of [
  ["phone", { width: 390, height: 844 }],
  ["desktop", { width: 1280, height: 800 }],
] as const) {
  test.describe(`the join prompt on a ${device}`, () => {
    test.use({ locale: "pt-BR", viewport, fakeState: signedInResident() });
    const l = LOCALES[0];

    test.beforeEach(async ({ page, baseURL, fakeApi }) => {
      fakeApi.use(signedInHandlers);
      fakeApi.use(tasksHandlers);
      fakeApi.on("GET /home/chores/settings", () => json(200, { residents: [{ you: true, chores: {} }] }));
      await seedSession(page, { email: RESIDENT_EMAIL });
      await launchApp(page, baseURL!);
      await expect(page.getByRole("button", { name: l.refuse })).toBeVisible();
    });

    /** Opens the link and waits for the Sheet to stop sliding, which is when it has its listeners. */
    async function prompted(page: Page) {
      await openLink(page, "#invite=abc123");
      const dialog = page.getByRole("dialog", { name: l.heading });
      await expect(dialog.getByRole("button", { name: l.join })).toBeVisible();
      await dialog.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
      return dialog;
    }

    test("cannot be dismissed while the join is out, and one tap too many sends one accept", async ({ page, fakeApi }) => {
      let release!: () => void;
      const released = new Promise<void>((resolve) => (release = resolve));
      await page.route(/\/invites\/abc123\/accept$/, async (route) => {
        await released;
        await route.fallback();
      });
      fakeApi.on("POST /invites/abc123/accept", () => json(500, { error: "internal error" }));
      const dialog = await prompted(page);
      await dialog.getByRole("button", { name: l.join }).dblclick();
      await expect(dialog.getByRole("button", { name: "Saindo e entrando..." })).toBeDisabled();

      await page.keyboard.press("Escape");
      await page.mouse.click(5, 5);
      const box = (await dialog.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + 20);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height, { steps: 5 });
      await page.mouse.up();
      await expect(dialog).toBeVisible();

      release();
      await expect(dialog.getByRole("alert")).toBeVisible();
      expect(fakeApi.requests.filter((r) => r.path === "/invites/abc123/accept")).toHaveLength(1);
      // The Invite is kept, so the retry is there.
      await expect(dialog.getByRole("button", { name: l.join })).toBeEnabled();
    });

    test("leaves nothing locked after not now", async ({ page }) => {
      const dialog = await prompted(page);
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await expect.poll(() => leftBehind(page)).toEqual(FREE);
      await page.getByRole("button", { name: l.refuse }).click({ trial: true });
    });

    test("leaves nothing locked after already-here, with its Toast reachable", async ({ page, fakeApi }) => {
      fakeApi.on("POST /invites/abc123/accept", () => json(409, { error: "already_here" }));
      const dialog = await prompted(page);
      await dialog.getByRole("button", { name: l.join }).click();
      await expect(dialog).toHaveCount(0);
      await expect.poll(() => leftBehind(page)).toEqual(FREE);
      await page.locator('[data-slot="toast"]').getByRole("button", { name: l.dismiss }).click();
      await expect(page.locator('[data-slot="toast"]')).toHaveCount(0);
    });

    test("leaves nothing locked under the rating page after a join", async ({ page, fakeApi }) => {
      fakeApi.on("POST /invites/abc123/accept", (_, state) => json(200, state.home));
      const dialog = await prompted(page);
      await dialog.getByRole("button", { name: l.join }).click();
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(dialog).toHaveCount(0);
      await expect.poll(() => leftBehind(page)).toEqual(FREE);
      await page.getByRole("radiogroup").first().getByRole("radio").first().click({ trial: true });
    });
  });
}

test.describe("the join prompt at twice the text size, on a small phone", () => {
  test.use({ locale: "pt-BR", viewport: { width: 320, height: 568 }, fakeState: signedInResident() });

  test("can be scrolled to its last button", async ({ page, baseURL, fakeApi }) => {
    fakeApi.use(signedInHandlers);
    await seedSession(page, { email: RESIDENT_EMAIL });
    await launchApp(page, baseURL!);
    await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
    await openLink(page, "#invite=abc123");
    const stay = page.getByRole("dialog").getByRole("button", { name: LOCALES[0].stay });
    await expect(stay).toBeVisible();
    await page.getByRole("dialog").evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    await stay.scrollIntoViewIfNeeded();
    await expect(stay).toBeInViewport({ ratio: 1 });
    // In the viewport is not enough: nothing may be painted over it.
    await stay.click({ trial: true, timeout: 3000 });
  });
});
