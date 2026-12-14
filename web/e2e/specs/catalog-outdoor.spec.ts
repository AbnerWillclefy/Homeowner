import { test, expect } from "../fixtures";
import { catalogHandlers } from "../mocks/handlers/catalog";
import { signedInHandlers } from "../mocks/handlers/signedIn";
import { RESIDENT_EMAIL, signedInResident } from "../mocks/sampleHome";
import { seedSession } from "../mocks/session";
import { launchApp } from "../pages/launch";

// What this covers: the outdoor areas in the Catalog's questions page, opened from the Chores tab of a Home with no
// Chores. Each area is a counter that starts at 0 and stops at 0 and at 10, there is no "None", and two gardens
// become two Chores in the review. In pt-BR.

const LOCALES = [
  {
    locale: "pt-BR",
    suggest: "Sugerir afazeres",
    gardens: "Jardins",
    none: "Nenhuma",
    names: ["Regar o jardim 1", "Regar o jardim 2"],
  },
] as const;

for (const l of LOCALES) {
  test.describe(l.locale, () => {
    test.use({ locale: l.locale, fakeState: { ...signedInResident(), chores: [] } });

    test.beforeEach(async ({ page, baseURL, fakeApi }) => {
      fakeApi.use(signedInHandlers);
      fakeApi.use(catalogHandlers);
      await seedSession(page, { email: RESIDENT_EMAIL });
      await launchApp(page, baseURL!);
      await page.getByRole("navigation").getByRole("link").nth(1).click();
      await page.getByRole("button", { name: l.suggest }).first().click();
      await expect(page.getByRole("heading", { level: 1, name: "Sobre o seu lar" })).toBeVisible();
    });

    test("the area counter starts at 0 and has no None", async ({ page }) => {
      const group = page.getByRole("group", { name: l.gardens, exact: true });
      await expect(group.getByRole("status")).toHaveText("0");
      await expect(group.getByRole("button", { name: `Menos: ${l.gardens}` })).toHaveAttribute("aria-disabled", "true");
      await expect(page.getByText(l.none, { exact: true })).toHaveCount(0);
    });

    test("two gardens become two Chores in the review", async ({ page, fakeApi }) => {
      const more = page.getByRole("button", { name: `Mais: ${l.gardens}` });
      await more.click();
      await more.click();
      await page.getByRole("button", { name: l.suggest, exact: true }).click();

      for (const name of l.names) await expect(page.getByRole("checkbox", { name, exact: true })).toBeVisible();
      const sent = fakeApi.requests.filter((r) => r.method === "POST" && r.path === "/catalog/proposals");
      expect(sent.map((r) => (r.body as { outdoor?: unknown }).outdoor)).toEqual([{ balconies: 0, yards: 0, gardens: 2 }]);
    });

    test("the counter stops at 10", async ({ page }) => {
      const more = page.getByRole("button", { name: `Mais: ${l.gardens}` });
      for (let i = 0; i < 11; i++) await more.click({ force: true });
      await expect(page.getByRole("group", { name: l.gardens, exact: true }).getByRole("status")).toHaveText("10");
      await expect(more).toHaveAttribute("aria-disabled", "true");
    });
  });
}
