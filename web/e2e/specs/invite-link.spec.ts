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
// and sends a held Recusar before joining.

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

    test("a second link over a dead one offers to join", async ({ page, fakeApi }) => {
      fakeApi.on("POST /invites/used1/accept", () => json(410, { error: "used" }));
      await openLink(page, "#invite=used1");
      await prompt(page).getByRole("button", { name: l.join }).click();
      await expect(page.getByRole("alert").filter({ hasText: l.dead })).toBeVisible();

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
          await expect(dialog.getByRole("alert")).toContainText(text);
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
      await prompt(page).getByRole("button", { name: l.join }).click();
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
