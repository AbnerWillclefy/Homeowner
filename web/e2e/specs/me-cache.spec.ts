import { test, expect } from "../fixtures";
import { signedInHandlers } from "../mocks/handlers/signedIn";
import { hold } from "../mocks/hold";
import { RESIDENT_EMAIL, signedInResident } from "../mocks/sampleHome";
import { seedSession } from "../mocks/session";
import { launchApp, visit } from "../pages/launch";

// What this covers: the Me tab over the query cache. Opening Me again shows the cached rows at once with the
// quiet Refreshing indicator in the Me header (not the skeleton) while GET /me/profile is held. A first visit
// still shows the skeleton.

test.use({ fakeState: signedInResident() });

test.beforeEach(async ({ page, fakeApi }) => {
  fakeApi.use(signedInHandlers);
  await seedSession(page, { email: RESIDENT_EMAIL });
});

test("Me opens at once from the cache with the indicator while the profile read is held", async ({ page }) => {
  await visit(page, "/me");
  const baseline = page.getByRole("button", { name: "Baseline" });
  await expect(baseline).toBeVisible();
  await page.getByRole("link", { name: "Today" }).click();
  await expect(page.getByRole("link", { name: "Me", exact: true })).toBeVisible();

  const held = hold(page, /\/me\/profile$/);
  await page.getByRole("link", { name: "Me", exact: true }).click();

  await expect(baseline).toBeVisible();
  await expect(page.getByRole("img", { name: "Refreshing" })).toBeVisible();
  held.release();
  await expect(page.getByRole("img", { name: "Refreshing" })).toHaveCount(0);
  await expect(baseline).toBeVisible();
});

test("a Me read that failed offline loads on its own when the connection returns, with no tap on Try again", async ({ page, baseURL, context }) => {
  // The read fails while the connection is down, and once more right after it returns: TanStack's single read at the
  // `online` event is what that second failure stands for. The pass at about 1 s is the first to be answered.
  let failing = true;
  await page.route(/\/me\/profile$/, async (route) => {
    if (route.request().resourceType() === "document" || !failing) return route.fallback();
    await route.abort("internetdisconnected");
  });
  await launchApp(page, baseURL!);
  await page.getByRole("link", { name: "Me", exact: true }).click();
  await expect(page.getByText(/Could not reach the service, so your details are not shown/)).toBeVisible();

  await context.setOffline(true);
  await context.setOffline(false);
  await page.waitForTimeout(100);
  failing = false;
  await expect(page.getByText(/Could not reach the service, so your details are not shown/)).toHaveCount(0, { timeout: 8000 });
  await expect(page.getByRole("button", { name: "Baseline" })).toBeVisible();
});
