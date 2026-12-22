import type { Page } from "@playwright/test";
import { test, expect } from "../fixtures";
import { json } from "../mocks/api";
import { catalogHandlers, propose } from "../mocks/handlers/catalog";
import { signedInHandlers } from "../mocks/handlers/signedIn";
import { RESIDENT_EMAIL, signedInResident } from "../mocks/sampleHome";
import { seedSession } from "../mocks/session";
import { visit } from "../pages/launch";

// What this covers: the Catalog's banners stay on screen when the page is scrolled to its buttons, in both locales.

const LOCALES = [
  {
    locale: "pt-BR",
    suggest: "Sugerir afazeres",
    review: "Afazeres sugeridos",
    suggestOffline: "Sem conexão. Nada foi sugerido e suas respostas continuam aqui.",
    saveOffline: "Sem conexão. Nada foi adicionado. Os afazeres continuam marcados.",
  },
  {
    locale: "en-US",
    suggest: "Suggest Chores",
    review: "Suggested Chores",
    suggestOffline: "No connection. Nothing was suggested and your answers are still here.",
    saveOffline: "No connection. Nothing was added. The Chores are still checked.",
  },
] as const;

/** Scrolls to the end, and checks there was something to scroll: otherwise the banner is on screen anyway. */
async function scrollToEnd(page: Page) {
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
}

for (const l of LOCALES) {
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 320, height: 568 },
  ]) {
    test.describe(`${l.locale} at ${viewport.width}px`, () => {
      test.use({ locale: l.locale, viewport, fakeState: { ...signedInResident(), chores: [] } });

      test.beforeEach(async ({ page, fakeApi }) => {
        fakeApi.use(signedInHandlers);
        fakeApi.use(catalogHandlers);
        await seedSession(page, { email: RESIDENT_EMAIL });
        await visit(page, "/chores/catalog");
      });

      test("a suggestion that fails for lack of connection says so where the button was tapped", async ({ page }) => {
        await page.route(/\/catalog\/proposals$/, (route) => route.abort("internetdisconnected"));
        await expect(page.getByRole("button", { name: l.suggest, exact: true })).toBeVisible();
        await scrollToEnd(page);
        await page.getByRole("button", { name: l.suggest, exact: true }).click();
        const banner = page.getByRole("status").filter({ hasText: l.suggestOffline });
        await expect(banner).toBeInViewport({ ratio: 1 });
      });

      test("the review shows a lost connection while the list is scrolled", async ({ page, fakeApi, context }) => {
        // Long enough to scroll at 390px too.
        fakeApi.on("POST /catalog/proposals", () => json(200, { proposals: propose({ rooms: { bedrooms: 5, kitchens: 1, bathrooms: 4, livingRooms: 4, laundryAreas: 1 } }) }));
        await page.getByRole("button", { name: l.suggest, exact: true }).click();
        await expect(page.getByRole("heading", { level: 1, name: l.review })).toBeVisible();
        await scrollToEnd(page);
        await context.setOffline(true);
        await expect(page.getByRole("status").filter({ hasText: l.saveOffline })).toBeInViewport({ ratio: 1 });
      });
    });
  }
}
