import type { Page } from "@playwright/test";
import { test, expect } from "../fixtures";
import { json } from "../mocks/api";
import { signedInHandlers } from "../mocks/handlers/signedIn";
import { RESIDENT_EMAIL, signedInResident } from "../mocks/sampleHome";
import { seedSession } from "../mocks/session";
import { visit } from "../pages/launch";

// What this covers, in both locales: the screen a signed-in Resident sees with no Home (NoHome.dc.html), reached by
// leaving a Home. Its one h1 takes focus after the leave; the line saying which Home was left lasts for the session
// (named and unnamed Home, gone after a reload); every Home tab shows it with no tab bar and an "Eu" that opens Me;
// the invite choice stores the link and opens the join Dialog; the create choice posts a Home with no Chores, shows
// Continue busy while it is held and a danger Banner with "Tentar de novo" when it fails.

const LOCALES = [
  {
    locale: "pt-BR",
    heading: "Você está sem lar",
    left: (name: string) => `Você saiu do lar ${name}.`,
    leftUnnamed: "Você saiu do lar.",
    leave: "Sair deste lar",
    leaveConfirm: "Sair do lar",
    create: "Criar um lar",
    join: "Tenho um convite",
    nameLabel: "Nome do lar",
    linkLabel: "Link do convite",
    linkInvalid: "Este link não é um convite.",
    next: "Continuar",
    creating: "Criando…",
    retry: "Tentar de novo",
    me: "Eu",
    nav: "Principal",
    chores: "Afazeres",
    joinHeading: "Entrar em um lar",
  },
  {
    locale: "en-US",
    heading: "You have no Home",
    left: (name: string) => `You left ${name}.`,
    leftUnnamed: "You left the Home.",
    leave: "Leave this Home",
    leaveConfirm: "Leave Home",
    create: "Create a Home",
    join: "I have an Invite",
    nameLabel: "Home name",
    linkLabel: "Invite link",
    linkInvalid: "This is not an Invite link.",
    next: "Continue",
    creating: "Creating…",
    retry: "Try again",
    me: "Me",
    nav: "Main",
    chores: "Chores",
    joinHeading: "Join a Home",
  },
] as const;

const NAME = "Apartamento 42";
const homePosts = (requests: { method: string; path: string; body?: unknown }[]) => requests.filter((r) => r.method === "POST" && r.path === "/home");

for (const l of LOCALES) {
  test.describe(l.locale, () => {
    test.use({ locale: l.locale, viewport: { width: 390, height: 844 }, fakeState: { ...signedInResident(), home: { ...signedInResident().home!, name: NAME } } });

    test.beforeEach(async ({ page, fakeApi }) => {
      fakeApi.use(signedInHandlers);
      await seedSession(page, { email: RESIDENT_EMAIL });
    });

    const leave = async (page: Page) => {
      await visit(page, "/home");
      await page.getByRole("button", { name: new RegExp(`^${l.leave}`) }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: l.leaveConfirm }).click();
    };
    const h1 = (page: Page) => page.getByRole("heading", { level: 1 });

    test("after a leave focus is on the one h1, the line names the Home, there is no tab bar, and every tab shows it", async ({ page }) => {
      await leave(page);
      await expect(h1(page)).toHaveCount(1);
      await expect(h1(page)).toHaveText(l.heading);
      await expect(h1(page)).toBeFocused();
      await expect(page.getByRole("status").filter({ hasText: l.left(NAME) })).toBeVisible();
      await expect(page.getByRole("radio", { name: new RegExp(`^${l.create}`) })).toBeChecked();
      await expect(page.getByRole("radio", { name: new RegExp(`^${l.join}`) })).toBeVisible();
      await expect(page.getByRole("navigation", { name: l.nav })).toHaveCount(0);
      await expect(page.getByRole("main")).toHaveCount(1);

      // "Eu" opens Me, which keeps the tab bar; its tabs lead back here, still with the line (session state, no reload).
      await page.getByRole("button", { name: l.me, exact: true }).click();
      await expect(page).toHaveURL((url) => url.pathname === "/me");
      await page.getByRole("navigation", { name: l.nav }).getByRole("link", { name: l.chores, exact: true }).click();
      await expect(page).toHaveURL((url) => url.pathname === "/chores");
      await expect(h1(page)).toHaveText(l.heading);
      await expect(page.getByRole("status").filter({ hasText: l.left(NAME) })).toBeVisible();
    });

    test("a Home with no name says only that the Resident left", async ({ page, fakeApi }) => {
      fakeApi.state.home = { ...fakeApi.state.home!, name: "" };
      await leave(page);
      await expect(page.getByRole("status").filter({ hasText: l.leftUnnamed })).toHaveText(l.leftUnnamed);
    });

    test("a reload shows the screen without the line", async ({ page }) => {
      await leave(page);
      await expect(page.getByRole("status").filter({ hasText: l.left(NAME) })).toBeVisible();
      await page.reload();
      await expect(h1(page)).toHaveText(l.heading);
      await expect(page.getByRole("status").filter({ hasText: l.leftUnnamed.replace(/\.$/, "") })).toHaveCount(0);
    });

    test("an invite link opens the join Dialog and sends no Home; a text that is not a link is refused", async ({ page, fakeApi }) => {
      fakeApi.on("GET /invites/abc123", () => json(200, { valid: true, expiresAt: "2030-01-22T03:00:00Z" }));
      fakeApi.on("GET /home/chores/settings", () => json(200, { residents: [{ you: true, chores: {} }] }));
      await leave(page);
      await page.getByRole("radio", { name: new RegExp(`^${l.join}`) }).check({ force: true });
      const link = page.getByRole("textbox", { name: l.linkLabel });
      await link.fill("not a link");
      await page.getByRole("button", { name: l.next, exact: true }).click();
      await expect(page.getByText(l.linkInvalid)).toBeVisible();

      await link.fill("https://app.example/#invite=abc123");
      await page.getByRole("button", { name: l.next, exact: true }).click();
      await expect(page.getByRole("heading", { name: l.joinHeading })).toBeVisible();
      expect(homePosts(fakeApi.requests)).toHaveLength(0);
    });

    test("creating sends one POST /home with no Chores, keeps the tab, and Continue is busy while it is held", async ({ page, fakeApi }) => {
      let release!: () => void;
      const released = new Promise<void>((resolve) => (release = resolve));
      await page.route(/\/home$/, async (route) => {
        if (route.request().method() === "POST") await released;
        await route.fallback();
      });
      await leave(page);
      await page.getByRole("textbox", { name: l.nameLabel }).fill("Casa nova");
      const next = page.getByRole("button", { name: l.next, exact: true });
      await next.click();

      const busy = page.getByRole("button", { name: l.creating });
      await expect(busy).toBeDisabled();
      await expect(busy).toHaveAttribute("aria-busy", "true");
      await expect(page.getByRole("textbox", { name: l.nameLabel })).toBeDisabled();
      await expect(page.getByRole("button", { name: l.me, exact: true })).toBeDisabled();
      release();

      await expect(h1(page)).not.toHaveText(l.heading);
      await expect(page).toHaveURL((url) => url.pathname === "/home");
      const posts = homePosts(fakeApi.requests);
      expect(posts).toHaveLength(1);
      expect(posts[0]!.body).toMatchObject({ name: "Casa nova" });
      expect(posts[0]!.body).not.toHaveProperty("chores");
      await expect(page.getByRole("navigation", { name: l.nav })).toBeVisible();
    });

    test("a failed create shows a danger alert, keeps what was typed, and Continue becomes the retry", async ({ page, fakeApi }) => {
      await leave(page);
      fakeApi.override("POST /home", json(500, { error: "internal error" }), { once: true });
      await page.getByRole("textbox", { name: l.nameLabel }).fill("Casa nova");
      await page.getByRole("button", { name: l.next, exact: true }).click();
      await expect(page.getByRole("alert")).toBeVisible();
      await expect(page.getByRole("textbox", { name: l.nameLabel })).toHaveValue("Casa nova");
      await page.getByRole("button", { name: l.retry }).click();
      await expect(h1(page)).not.toHaveText(l.heading);
      expect(homePosts(fakeApi.requests)).toHaveLength(2);
    });

    test("offline, Continue waits and the way to Me stays", async ({ page, context }) => {
      await leave(page);
      await context.setOffline(true);
      await expect(page.getByRole("button", { name: l.next, exact: true })).toBeDisabled();
      await expect(page.getByRole("button", { name: l.me, exact: true })).toBeEnabled();
    });

    test("the join choice still has the screen's one h1", async ({ page }) => {
      await leave(page);
      await expect(h1(page)).toHaveCount(1);
      await page.getByRole("radio", { name: new RegExp(`^${l.join}`) }).check({ force: true });
      await expect(h1(page)).toHaveCount(1);
    });
  });
}
