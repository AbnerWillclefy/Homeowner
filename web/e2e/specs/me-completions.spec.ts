import type { Page } from "@playwright/test";
import { test, expect } from "../fixtures";
import { json } from "../mocks/api";
import { residentsHandlers } from "../mocks/handlers/residents";
import { signedInHandlers } from "../mocks/handlers/signedIn";
import { hold } from "../mocks/hold";
import { RESIDENT_EMAIL, signedInResident, thirtyDayHistory } from "../mocks/sampleHome";
import { seedSession } from "../mocks/session";
import { launchApp, visit } from "../pages/launch";

// What this covers, in pt-BR and at the largest text size: Me's History row and the Minhas conclusões screen it opens
// (/me/completions). The row's caption counts the last 30 days; the screen lists them by day, newest first, with the
// older days dated; the "with" line of a two-person Completion; the neutral empty state; the skeleton while the
// detail is held, with Me's rows usable; a failed detail with Retry that recovers; a failed Residents list that
// offers Retry and never says "nothing completed"; only the Change time action on a Completion (the rest is in
// me-change-time.spec.ts); Back returning focus to the row; and the shared query key (no second detail read inside
// staleTime, a deep link to your own id redirecting to Me).

const LOCALES = [
  {
    locale: "pt-BR",
    me: "Eu",
    home: "Lar",
    heading: "Minhas conclusões",
    row: /^Minhas conclusões/,
    caption: "5 nos últimos 30 dias",
    historyHeading: "Histórico",
    today: "Hoje",
    yesterday: "Ontem",
    older: ["quarta-feira, 2 de janeiro", "segunda-feira, 17 de dezembro"],
    vacuumMeta: "Pisos · 9:15 · com Bruna Souza",
    empty: "Quando você concluir uma tarefa, ela aparece aqui.",
    none: "Nada nos últimos 30 dias",
    error: "Não foi possível carregar suas conclusões. Tente de novo em instantes.",
    retry: "Tentar novamente",
    baseline: "Energia base",
    change: /^Mudar horário/,
  },
] as const;

const withHistory = () => {
  const state = signedInResident();
  state.residents![0]!.completions = thirtyDayHistory();
  return state;
};

const nav = (page: Page, name: string) => page.getByRole("navigation").getByRole("link", { name, exact: true });
const detailReads = (requests: { method: string; path: string }[]) => requests.filter((r) => r.method === "GET" && r.path === "/home/residents/resident-1");
// The largest text size: the root font size doubled, so every rem grows with it.
const largestText = (page: Page) => page.addInitScript(() => void document.addEventListener("DOMContentLoaded", () => (document.documentElement.style.fontSize = "200%")));

for (const l of LOCALES) {
  test.describe(l.locale, () => {
    test.use({ locale: l.locale, viewport: { width: 390, height: 844 }, fakeState: withHistory() });

    test.beforeEach(async ({ page, fakeApi }) => {
      fakeApi.use(signedInHandlers);
      await seedSession(page, { email: RESIDENT_EMAIL });
      await largestText(page);
    });

    async function openMe(page: Page, baseURL: string | undefined) {
      await launchApp(page, baseURL!);
      await nav(page, l.me).click();
    }
    /** Me, then the History row. */
    async function openCompletions(page: Page, baseURL: string | undefined) {
      await openMe(page, baseURL);
      await page.getByRole("link", { name: l.row }).click();
      await expect(page.getByRole("heading", { name: l.heading, level: 1 })).toBeVisible();
    }
    const days = (page: Page) => page.getByRole("heading", { level: 2 });

    test("the History row on Me says how many Completions the last 30 days hold, and opens the screen", async ({ page, baseURL }) => {
      await openMe(page, baseURL);
      const row = page.getByRole("link", { name: l.row });
      await expect(row).toContainText(l.caption);
      await expect(page.getByRole("heading", { name: l.historyHeading, level: 2 })).toBeVisible();
      await row.click();
      await expect(page).toHaveURL((url) => url.pathname === "/me/completions");
      await expect(nav(page, l.me)).toHaveAttribute("aria-current", "page");
      await expect(page.getByText(l.caption, { exact: true })).toBeVisible();
    });

    test("shows the last 30 days by day, newest first, older days dated, and who a Completion was done with", async ({ page, baseURL }) => {
      await openCompletions(page, baseURL);
      await expect(days(page)).toHaveText([l.today, l.yesterday, ...l.older]);

      const rows = page.getByRole("listitem").filter({ hasText: " · " });
      await expect(rows).toHaveCount(5);
      await expect(rows.nth(0)).toContainText("Deep clean the shower");
      await expect(rows.nth(1)).toContainText("Vacuum the living room");
      await expect(rows.nth(1)).toContainText(l.vacuumMeta);
      await expect(rows.nth(2)).toContainText("Clean the stove");
      await expect(rows.nth(3)).toContainText("Wash the dishes");
      await expect(rows.nth(4)).toContainText("Mop the floors");
      await expect(page.getByText("Old chore")).toHaveCount(0);
    });

    test("has only the Change time action on a Completion (see me-change-time) and nothing is cut off", async ({ page, baseURL }) => {
      await openCompletions(page, baseURL);
      const list = page.getByRole("main");
      await expect(list.getByRole("button", { name: l.change })).toHaveCount(5);
      await expect(list.getByRole("button")).toHaveCount(5);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    });

    test("Back returns to Me with focus on the History row", async ({ page, baseURL }) => {
      await openCompletions(page, baseURL);
      await page.getByRole("main").getByRole("link", { name: l.me, exact: true }).click();
      await expect(page).toHaveURL((url) => url.pathname === "/me");
      await expect(page.getByRole("link", { name: l.row })).toBeFocused();
    });

    test.describe("with nothing completed", () => {
      test.use({ fakeState: signedInResident() });

      test("shows a calm empty state and no alert, and the row says nothing happened", async ({ page, baseURL }) => {
        await openMe(page, baseURL);
        await expect(page.getByRole("link", { name: l.row })).toContainText(l.none);
        await page.getByRole("link", { name: l.row }).click();
        await expect(page.getByText(l.empty)).toBeVisible();
        await expect(page.getByText(l.empty)).not.toContainText("!");
        await expect(page.getByRole("alert")).toHaveCount(0);
        await expect(days(page)).toHaveCount(0);
      });
    });

    test("holds a skeleton while the history loads, with Me's rows usable", async ({ page, baseURL }) => {
      const held = hold(page, /\/home\/residents\/resident-1$/);
      await openMe(page, baseURL);
      // The row never waits on the count, and opens the screen at once.
      await page.getByRole("link", { name: l.row }).click();
      await expect(page.getByTestId("my-completions-skeleton")).toBeVisible();
      await expect(page.getByRole("heading", { name: l.heading, level: 1 })).toBeVisible();
      await expect(page.getByText(l.empty)).toHaveCount(0);

      held.release();
      await expect(days(page).first()).toBeVisible();
      await expect(page.getByTestId("my-completions-skeleton")).toHaveCount(0);
    });

    test("a failed read shows the message and Retry on the screen, Me's rows still work, and Retry recovers", async ({ page, baseURL, fakeApi }) => {
      fakeApi.override("GET /home/residents/{id}", json(500, { error: "internal error" }));
      await openMe(page, baseURL);
      // The failed read only leaves the count out; the row still navigates.
      await expect(page.getByRole("link", { name: l.row })).toBeVisible();
      await page.getByRole("button", { name: l.baseline }).click();
      await expect(page.getByRole("dialog", { name: l.baseline })).toBeVisible();
      await page.keyboard.press("Escape");
      await page.getByRole("link", { name: l.row }).click();
      await expect(page.getByRole("alert").filter({ hasText: l.error })).toBeVisible();
      await expect(page.getByRole("heading", { name: l.heading, level: 1 })).toBeVisible();

      fakeApi.use(residentsHandlers);
      await page.getByRole("button", { name: l.retry }).click();
      await expect(days(page).first()).toBeVisible();
      await expect(page.getByRole("alert")).toHaveCount(0);
    });

    test("a failed Residents list offers Retry that reloads it, and never says nothing was completed", async ({ page, baseURL, fakeApi }) => {
      // The list fails on every read until the failure shows: how often the Shell reads it before Me depends on timing (ADR 0016).
      fakeApi.override("GET /home/residents", json(500, { error: "internal error" }));
      await openCompletions(page, baseURL);
      await expect(page.getByRole("alert").filter({ hasText: l.error })).toBeVisible();
      await expect(page.getByText(l.empty)).toHaveCount(0);
      expect(detailReads(fakeApi.requests)).toHaveLength(0);

      fakeApi.use(residentsHandlers);
      await page.getByRole("button", { name: l.retry }).click();
      await expect(days(page).first()).toBeVisible();
    });

    test("opening your own id redirects to Me without a second read of the history", async ({ page, baseURL, fakeApi }) => {
      await openCompletions(page, baseURL);
      expect(detailReads(fakeApi.requests)).toHaveLength(1);

      // In the app, as a link would: leave Me for Home, then go to your own Resident page.
      await nav(page, l.home).click();
      await page.evaluate(() => {
        history.pushState({}, "", "/home/residents/resident-1");
        dispatchEvent(new PopStateEvent("popstate"));
      });
      await expect(page).toHaveURL((url) => url.pathname === "/me");
      await expect(page.getByRole("link", { name: l.row })).toContainText(l.caption);
      expect(detailReads(fakeApi.requests)).toHaveLength(1);
    });

    test("a deep link to your own id lands on Me with the history row, read once", async ({ page, fakeApi }) => {
      await visit(page, "/home/residents/resident-1");
      await expect(page).toHaveURL((url) => url.pathname === "/me");
      await expect(page.getByRole("link", { name: l.row })).toContainText(l.caption);
      expect(detailReads(fakeApi.requests)).toHaveLength(1);
    });

    test("a deep link to Minhas conclusões shows the list", async ({ page }) => {
      await visit(page, "/me/completions");
      await expect(page.getByRole("heading", { name: l.heading, level: 1 })).toBeVisible();
      await expect(days(page).first()).toBeVisible();
    });
  });
}
