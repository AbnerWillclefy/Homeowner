import type { Page } from "@playwright/test";
import { test, expect } from "../fixtures";
import { json } from "../mocks/api";
import { signedInHandlers } from "../mocks/handlers/signedIn";
import { uncheckedDay } from "../mocks/handlers/today";
import { RESIDENT_EMAIL, signedInResident } from "../mocks/sampleHome";
import { seedSession } from "../mocks/session";
import { launchApp, visit } from "../pages/launch";

// What this covers: the Check-in Sheet opening by itself on Today when the day has no Check-in. It opens on a cold
// start; its ✕ and Escape close it, the hero card keeps asking the Energy question and gets focus back, and it stays closed on
// the same day (switching tabs, resuming) until the next launch; a new Home day opens it again; a saved Check-in
// or any tab but Today never opens it; it waits behind the Invite, the rating page and the start choice. Each
// test runs in pt-BR.

const LOCALES = [
  {
    locale: "pt-BR",
    wordmark: "Check-in de hoje",
    hero: "Seu dia",
    question: "Como está a sua energia hoje?",
    restrictions: "Alguma restrição só hoje?",
    close: "Fechar",
    save: "Salvar check-in",
    chores: "Afazeres",
    today: "Hoje",
    join: "Sair do meu lar e entrar neste",
    inviteHeading: "Entrar significa sair do seu lar",
    ratingHeading: "Avalie os afazeres mais pesados",
    ratingDone: "Concluir",
    startHeading: "Quando você quer as suas tarefas?",
    startTomorrow: "Começar amanhã",
  },
] as const;

const CHECK_IN_READ = /\/home\/check-in$/;

for (const l of LOCALES) {
  test.describe(l.locale, () => {
    test.use({ locale: l.locale, viewport: { width: 390, height: 844 }, fakeState: { ...signedInResident(), checkIn: uncheckedDay() } });

    test.beforeEach(async ({ page, fakeApi }) => {
      fakeApi.use(signedInHandlers);
      await seedSession(page, { email: RESIDENT_EMAIL });
    });

    const dialog = (page: Page) => page.getByRole("dialog", { name: l.wordmark });
    const hero = (page: Page) => page.getByRole("region", { name: l.hero });
    const question = (page: Page) => hero(page).getByRole("radiogroup", { name: l.question });
    const tab = (page: Page, name: string) => page.getByRole("navigation").getByRole("link", { name, exact: true });
    /** A resume of the app, sent until the Check-in read it triggers has gone out and answered. */
    async function resume(page: Page) {
      await expect(async () => {
        const read = page.waitForResponse(CHECK_IN_READ, { timeout: 500 });
        await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange", { bubbles: true })));
        await read;
      }).toPass();
    }

    test("a cold start on Today opens the dialog by itself, with focus inside it", async ({ page, baseURL }) => {
      await launchApp(page, baseURL!);
      await expect(dialog(page)).toBeVisible();
      await expect(dialog(page).and(page.locator(":focus-within"))).toHaveCount(1);
      await expect(page.getByRole("dialog")).toHaveCount(1);
    });

    test("its ✕ closes it, the hero card keeps the question and gets focus, and switching tabs does not bring it back", async ({ page, baseURL }) => {
      await launchApp(page, baseURL!);
      await dialog(page).getByRole("button", { name: l.close, exact: true }).click();
      await expect(dialog(page)).toBeHidden();
      await expect(hero(page)).toBeFocused();
      await expect(question(page)).toBeVisible();

      await tab(page, l.chores).click();
      await expect(tab(page, l.chores)).toHaveAttribute("aria-current", "page");
      await tab(page, l.today).click();
      await expect(tab(page, l.today)).toHaveAttribute("aria-current", "page");
      await expect(question(page)).toBeVisible();
      await expect(page.getByRole("dialog")).toHaveCount(0);
    });

    test("Escape is the same as the ✕, and focus ends on the hero card", async ({ page, baseURL }) => {
      await launchApp(page, baseURL!);
      await expect(dialog(page)).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(dialog(page)).toBeHidden();
      await expect(hero(page)).toBeFocused();
      await expect(question(page)).toBeVisible();
    });

    test("a resume on the same day does not reopen it, and a reload does", async ({ page, baseURL }) => {
      await launchApp(page, baseURL!);
      await expect(dialog(page)).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(dialog(page)).toBeHidden();

      await resume(page);
      await expect(page.getByRole("dialog")).toHaveCount(0);

      await page.reload();
      await expect(dialog(page)).toBeVisible();
      await expect(dialog(page).and(page.locator(":focus-within"))).toHaveCount(1);
    });

    test("a resume on a new Home day opens it again", async ({ page, baseURL, fakeApi }) => {
      await launchApp(page, baseURL!);
      await expect(dialog(page)).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(dialog(page)).toBeHidden();

      fakeApi.state.checkIn = uncheckedDay("2030-01-16");
      await resume(page);
      await expect(dialog(page)).toBeVisible();
    });

    test("an auto-open after one from the hero card returns focus to the hero card", async ({ page, baseURL, fakeApi }) => {
      await launchApp(page, baseURL!);
      await expect(dialog(page)).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(dialog(page)).toBeHidden();
      await hero(page).getByRole("button", { name: l.restrictions, exact: true }).click();
      await expect(dialog(page)).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(dialog(page)).toBeHidden();

      fakeApi.state.checkIn = uncheckedDay("2030-01-16");
      await resume(page);
      await expect(dialog(page)).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(dialog(page)).toBeHidden();
      await expect(hero(page)).toBeFocused();
    });

    test("a Check-in saved for today means no dialog on launch", async ({ page, baseURL, fakeApi }) => {
      fakeApi.state.checkIn = { date: "2030-01-15", checkedIn: true, level: "normal", restrictions: [] };
      await launchApp(page, baseURL!);
      await expect(hero(page).getByRole("button", { name: /^Energia: / })).toBeVisible();
      await expect(page.getByRole("dialog")).toHaveCount(0);
    });

    for (const path of ["/chores", "/home", "/me"]) {
      test(`a cold start on ${path} does not open it, and has no hero card to reopen it`, async ({ page, baseURL }) => {
        await visit(page, new URL(path, baseURL!).toString());
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await expect(hero(page)).toHaveCount(0);
        await expect(page.getByRole("dialog")).toHaveCount(0);
      });
    }

    test("a refetch that says checked in does not close a form that is open", async ({ page, baseURL, fakeApi }) => {
      await launchApp(page, baseURL!);
      await expect(dialog(page)).toBeVisible();

      // Saved on another device while this one has the form open.
      fakeApi.state.checkIn = { date: "2030-01-15", checkedIn: true, level: "low", restrictions: [] };
      await resume(page);
      await expect(dialog(page)).toBeVisible();
      await expect(dialog(page).getByRole("radio")).toHaveCount(4);
      await expect(dialog(page).getByRole("button", { name: l.save, exact: true })).toBeVisible();
    });

    test("a day rolling over under an open form stays open, and its ✕ closes it for the new day", async ({ page, baseURL, fakeApi }) => {
      await launchApp(page, baseURL!);
      await expect(dialog(page)).toBeVisible();

      // Midnight passes while the form is open: the Home now reads the next day, still unchecked.
      fakeApi.state.checkIn = uncheckedDay("2030-01-16");
      await resume(page);
      await expect(dialog(page)).toBeVisible();

      // The Resident has seen the 16th's prompt: its ✕ closes it and a same-day resume does not reopen it.
      await dialog(page).getByRole("button", { name: l.close, exact: true }).click();
      await expect(dialog(page)).toBeHidden();
      await resume(page);
      await expect(dialog(page)).toBeHidden();
      await expect(hero(page)).toBeFocused();
    });

    test("a failed Check-in read opens nothing",async ({ page, baseURL, fakeApi }) => {
      fakeApi.override("GET /home/check-in", json(500, { error: "boom" }));
      await launchApp(page, baseURL!);
      await expect(hero(page).getByRole("alert")).toHaveText("Energia indisponível.");
      await expect(page.getByRole("dialog")).toHaveCount(0);
    });

    test("it waits behind the Invite, the rating page and the start choice, then opens", async ({ page, baseURL, fakeApi }) => {
      fakeApi.on("GET /invites/abc123", () => json(200, { valid: true, expiresAt: "2030-01-22T03:00:00Z" }));
      fakeApi.on("GET /home/chores/settings", () => json(200, { residents: [{ you: true, chores: {} }] }));
      fakeApi.on("POST /invites/abc123/accept", (_, state) => json(200, state.home));
      await visit(page, new URL("/#invite=abc123", baseURL!).toString());

      // The Invite first, alone.
      await expect(page.getByRole("dialog", { name: l.inviteHeading })).toBeVisible();
      await expect(page.getByRole("dialog")).toHaveCount(1);
      await page.getByRole("button", { name: l.join, exact: true }).click();

      // Then the rating page, alone: it takes the place of the tabs, so no dialog is open.
      await expect(page.getByRole("heading", { name: l.ratingHeading, level: 1 })).toBeVisible();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(page.getByRole("navigation")).toHaveCount(0);
      await page.getByRole("button", { name: l.ratingDone, exact: true }).click();

      // Then the start choice, alone.
      await expect(page.getByRole("dialog", { name: l.startHeading })).toBeVisible();
      await expect(page.getByRole("dialog")).toHaveCount(1);
      await page.getByRole("button", { name: l.startTomorrow, exact: true }).click();

      // Only now the Check-in.
      await expect(dialog(page)).toBeVisible();
      await expect(page.getByRole("dialog")).toHaveCount(1);
    });

    test.describe("a joiner with unfinished onboarding", () => {
      test.use({ fakeState: { ...signedInResident(), home: null, onboardingStored: null } });

      test("goes past the Home step, not to Create Home from a cached answer", async ({ page, baseURL, fakeApi }) => {
        fakeApi.on("GET /invites/abc123", () => json(200, { valid: true, expiresAt: "2030-01-22T03:00:00Z" }));
        fakeApi.on("GET /home/chores", () => json(200, { chores: [] }));
        fakeApi.on("GET /home/chores/settings", () => json(200, { residents: [{ you: true, chores: {} }] }));
        fakeApi.on("POST /invites/abc123/accept", (_, state) => {
          state.home = { id: "home-2", name: "", timezone: "America/Sao_Paulo", allocationTime: "07:00" };
          return json(200, state.home);
        });
        await visit(page, new URL("/#invite=abc123", baseURL!).toString());
        await page.getByRole("button", { name: "Entrar neste lar", exact: true }).click();
        await expect(page).toHaveURL(/\/welcome\/baseline$/);
      });
    });
  });
}
