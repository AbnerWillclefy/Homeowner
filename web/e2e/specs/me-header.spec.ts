import type { Page } from "@playwright/test";
import { test, expect } from "../fixtures";
import { hold } from "../mocks/hold";
import { json, type FakeState } from "../mocks/api";
import { signedInHandlers } from "../mocks/handlers/signedIn";
import { RESIDENT_EMAIL, signedInResident } from "../mocks/sampleHome";
import { seedSession } from "../mocks/session";
import { launchApp } from "../pages/launch";
import { tabs } from "../pages/tabs";

// What this covers, in pt-BR: the Me header, one link to the edit route (Avatar initials, the name as the page's h1,
// the email, a pencil), the edit route "Nome e foto" (saving,
// clearing, the length message before and after the request, Back returning focus to the header row); no History
// section without a Home; and a failed GET /me that leaves the rows below working, with the h1 still there.

const LONG_NAME = "Abcdefghijklmnopqrstuvwxyzabcdefghijklmn"; // 40 characters, no break opportunity
const TOO_LONG = "a".repeat(41);
const LOCAL_PART = "resident";

const LOCALES = [
  {
    locale: "pt-BR",
    me: "Eu",
    today: "Hoje",
    edit: "Editar nome e foto",
    tier: "Nível Bronze",
    nameLabel: "Nome",
    save: "Salvar",
    back: "Eu",
    tooLong: "O nome pode ter no máximo 40 caracteres. Encurte e salve de novo.",
    loadFailed: "Não foi possível carregar seu nome.",
    retry: "Tentar de novo",
    baseline: "Energia base",
  },
] as const;

/** A Resident with a Home and (unless `name` is null) a name they set. */
function resident(name: string | null): FakeState {
  const state = signedInResident();
  if (name !== null) {
    state.user.displayName = name;
    state.residents![0]!.name = name;
  }
  return state;
}

const headerLink = (page: Page) => page.getByRole("link", { name: /Editar nome e foto$/ });
const back = (page: Page, name: string) => page.getByRole("main").getByRole("link", { name, exact: true });
const nav = (page: Page, name: string) => page.getByRole("navigation").getByRole("link", { name, exact: true });
const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

for (const l of LOCALES) {
  test.describe(l.locale, () => {
    test.use({ locale: l.locale, viewport: { width: 390, height: 844 } });

    test.beforeEach(async ({ page, fakeApi }) => {
      fakeApi.use(signedInHandlers);
      await seedSession(page, { email: RESIDENT_EMAIL });
    });

    async function openMe(page: Page, baseURL: string | undefined) {
      await launchApp(page, baseURL!);
      await nav(page, l.me).click();
    }

    test.describe("with a name", () => {
      test.use({ fakeState: resident("Abner Lima") });

      test("is one link: the initials, the name as the h1, the email and a pencil", async ({ page, baseURL }) => {
        await openMe(page, baseURL);
        const link = headerLink(page);
        await expect(link).toHaveAccessibleName(`Abner Lima ${l.tier} ${RESIDENT_EMAIL} ${l.edit}`);
        await expect(link.getByText("AL", { exact: true })).toBeVisible();
        await expect(page.getByRole("heading", { level: 1 })).toHaveText("Abner Lima");
        await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
        await expect(link.getByText(RESIDENT_EMAIL, { exact: true })).toBeVisible();

        const box = (await link.boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(44);
        await link.click();
        await expect(page).toHaveURL(/\/me\/edit$/);
        await expect(page.getByRole("heading", { level: 1, name: "Nome e foto" })).toBeVisible();
      });

      test("shows no tab bar on the edit screen, and Back returns to Me highlighted without saving", async ({ page, baseURL, fakeApi }) => {
        await openMe(page, baseURL);
        await headerLink(page).click();
        await expect(page).toHaveURL(/\/me\/edit$/);
        await expect(page.getByRole("heading", { level: 1, name: "Nome e foto" })).toBeVisible();
        await expect(page.getByRole("navigation")).toHaveCount(0);
        await page.getByLabel(l.nameLabel, { exact: true }).fill("Someone else");
        await back(page, l.back).click();
        await expect(page).toHaveURL(/\/me$/);
        await expect(nav(page, l.me)).toHaveAttribute("aria-current", "page");
        await expect(page.getByText("Abner Lima", { exact: true })).toBeVisible();
        // Back returns focus to the row that opened the screen.
        await expect(headerLink(page)).toBeFocused();
        expect(fakeApi.requests.some((r) => r.method === "PUT" && r.path === "/me/name")).toBe(false);
      });

      test("saving a name returns to Me, and Today opens at the Tasks without a reload", async ({ page, baseURL }) => {
        await openMe(page, baseURL);
        await page.evaluate(() => ((window as unknown as { __kept: boolean }).__kept = true));
        await headerLink(page).click();
        await page.getByLabel(l.nameLabel, { exact: true }).fill("  Bia Costa  ");
        await expect(page.getByText("9/40", { exact: true })).toBeVisible();
        await page.getByRole("button", { name: l.save }).click();

        await expect(page).toHaveURL(/\/me$/);
        await expect(page.getByRole("heading", { level: 1 })).toHaveText("Bia Costa");
        await expect(page.getByText("BC", { exact: true })).toBeVisible();
        await nav(page, l.today).click();
        await expect(page.getByRole("heading", { level: 1, name: /^Hoje$|^Today$/ })).toBeVisible();
        await expect(page.getByRole("heading", { level: 1, name: /, Bia Costa$/ })).toHaveCount(0);
        expect(await page.evaluate(() => (window as unknown as { __kept?: boolean }).__kept)).toBe(true);
      });

      test("Enter pressed twice saves the name once", async ({ page, baseURL, fakeApi }) => {
        await openMe(page, baseURL);
        await headerLink(page).click();
        const field = page.getByLabel(l.nameLabel, { exact: true });
        await field.fill("Bia Costa");
        const held = hold(page, /\/me\/name$/);
        await field.press("Enter");
        await expect(page.getByRole("button", { name: l.save })).toHaveAttribute("aria-busy", "true");
        await field.press("Enter");
        held.release();
        await expect(page).toHaveURL(/\/me$/);
        expect(fakeApi.requests.filter((r) => r.method === "PUT" && r.path === "/me/name")).toHaveLength(1);
      });

      test("clearing the name falls back to the email's local part", async ({ page, baseURL, fakeApi }) => {
        await openMe(page, baseURL);
        await headerLink(page).click();
        await page.getByLabel(l.nameLabel, { exact: true }).fill("   ");
        await page.getByRole("button", { name: l.save }).click();

        await expect(page).toHaveURL(/\/me$/);
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(LOCAL_PART);
        const put = fakeApi.requests.find((r) => r.method === "PUT" && r.path === "/me/name");
        expect(put?.body).toEqual({ name: null });
      });

      test("a name over 40 characters is stopped before any request", async ({ page, baseURL, fakeApi }) => {
        await openMe(page, baseURL);
        await headerLink(page).click();
        await page.getByLabel(l.nameLabel, { exact: true }).fill(TOO_LONG);
        await expect(page.getByRole("alert").filter({ hasText: l.tooLong })).toBeVisible();
        await expect(page.getByRole("button", { name: l.save })).toBeDisabled();
        expect(fakeApi.requests.some((r) => r.method === "PUT" && r.path === "/me/name")).toBe(false);

        await page.getByLabel(l.nameLabel, { exact: true }).fill(LONG_NAME);
        await expect(page.getByRole("button", { name: l.save })).toBeEnabled();
        expect(await noOverflow(page)).toBe(true);
      });

      test("the API's too_long answer is shown in plain words and keeps what was typed", async ({ page, baseURL, fakeApi }) => {
        fakeApi.override("PUT /me/name", json(400, { error: "too_long" }));
        await openMe(page, baseURL);
        await headerLink(page).click();
        await page.getByLabel(l.nameLabel, { exact: true }).fill(LONG_NAME);
        await page.getByRole("button", { name: l.save }).click();
        await expect(page.getByRole("alert").filter({ hasText: l.tooLong })).toBeVisible();
        await expect(page).toHaveURL(/\/me\/edit$/);
        await expect(page.getByLabel(l.nameLabel, { exact: true })).toHaveValue(LONG_NAME);
      });

      test("a 40-character name wraps instead of overflowing on Me", async ({ page, baseURL, fakeApi }) => {
        fakeApi.state.user.displayName = LONG_NAME;
        await openMe(page, baseURL);
        await expect(page.getByText(LONG_NAME, { exact: true })).toBeVisible();
        expect(await noOverflow(page)).toBe(true);
      });
    });

    test.describe("with nothing set", () => {
      test.use({ fakeState: resident(null) });

      test("shows the email's local part as the name, and the same link opens the edit route", async ({ page, baseURL }) => {
        await openMe(page, baseURL);
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(LOCAL_PART);
        await headerLink(page).click();
        await expect(page).toHaveURL(/\/me\/edit$/);
        await expect(page.getByLabel(l.nameLabel, { exact: true })).toHaveValue("");
      });
    });

    test.describe("without a Home", () => {
      test.use({ fakeState: { ...resident("Abner Lima"), home: null } });

      // The no-Home screen has no tab bar: its top bar's "Eu" is the way to Me.
      async function openMe(page: Page, baseURL: string | undefined) {
        await launchApp(page, baseURL!);
        await page.getByRole("button", { name: l.me, exact: true }).click();
      }

      test("shows the name as the h1", async ({ page, baseURL }) => {
        await openMe(page, baseURL);
        await expect(page.getByRole("heading", { level: 1 })).toHaveText("Abner Lima");
      });

      test("shows the profile and App parts and no history part", async ({ page, baseURL }) => {
        await openMe(page, baseURL);
        await expect(page.getByRole("heading", { name: /^(How the plan knows you|Como o plano te conhece)$/, level: 2 })).toBeVisible();
        await expect(page.getByRole("heading", { name: "App", level: 2 })).toBeVisible();
        await expect(page.getByRole("heading", { name: /^(History|Histórico)$/ })).toHaveCount(0);
      });
    });

    test.describe("when GET /me fails", () => {
      test.use({ fakeState: resident("Abner Lima") });

      test("shows Retry, keeps the rows working, and Retry brings the header back", async ({ page, baseURL, fakeApi }) => {
        // The app asks for /me more than once while it starts, so the failure is switched off by hand, not by count.
        let broken = true;
        fakeApi.override("GET /me", (_, state) => {
          if (broken) return json(500, { error: "internal error" });
          const { id, email, displayName, photoUrl } = state.user;
          return json(200, { id, email, displayName: displayName ?? null, name: displayName ?? email, photoUrl: photoUrl ?? null });
        });
        await openMe(page, baseURL);
        await expect(page.getByRole("alert").filter({ hasText: l.loadFailed })).toBeVisible();
        // The page still has its one h1, off screen, while the name cannot load.
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(l.me);
        await tabs.me.open(page, l.baseline);
        await page.keyboard.press("Escape");

        broken = false;
        await page.getByRole("button", { name: l.retry }).click();
        await expect(page.getByRole("heading", { level: 1 })).toHaveText("Abner Lima");
      });

      test("the edit screen shows Retry too, and Retry brings the form back", async ({ page, baseURL, fakeApi }) => {
        let broken = false;
        fakeApi.override("GET /me", (_, state) => {
          if (broken) return json(500, { error: "internal error" });
          const { id, email, displayName, photoUrl } = state.user;
          return json(200, { id, email, displayName: displayName ?? null, name: displayName ?? email, photoUrl: photoUrl ?? null });
        });
        await openMe(page, baseURL);
        await headerLink(page).click();
        await expect(page.getByLabel(l.nameLabel, { exact: true })).toBeVisible();

        // Reloading on the edit route makes the app ask for /me again, now failing.
        broken = true;
        await page.reload();
        await expect(page.getByRole("alert").filter({ hasText: l.loadFailed })).toBeVisible();
        broken = false;
        await page.getByRole("button", { name: l.retry }).click();
        await expect(page.getByLabel(l.nameLabel, { exact: true })).toHaveValue("Abner Lima");
      });
    });
  });
}
