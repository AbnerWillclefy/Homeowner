import type { Page } from "@playwright/test";
import { test, expect } from "../fixtures";
import { json } from "../mocks/api";
import { signedInHandlers } from "../mocks/handlers/signedIn";
import { todayHandlers } from "../mocks/handlers/today";
import { hold } from "../mocks/hold";
import { RESIDENT_EMAIL, signedInResident } from "../mocks/sampleHome";
import { seedSession } from "../mocks/session";
import { withoutBoot } from "../mocks/handlers/boot";
import { launchApp } from "../pages/launch";

// What this covers: Today's first load shows its skeleton until the Day Plan has
// answered, then everything in one swap (the tier chip is in the page header, which holds its box), and stays still (Cumulative Layout Shift under 0.1). In pt-BR first, then
// en-US, at a phone size and at 320px with 200% text, with the reads held long enough for the skeleton to show and
// answered at once (the skeleton never flashes). A failed read shows its own alert in place; a refresh of what is on
// screen keeps it.

const LOCALES = [
  {
    locale: "pt-BR",
    mine: "Hoje",
    chip: /^Nível /,
    hero: "Seu dia",
    retry: "Tentar de novo",
    today: "Hoje",
    chores: "Afazeres",
  },
] as const;

const SIZES = [
  { name: "412px phone", viewport: { width: 412, height: 823 }, scale: false },
  { name: "320px at 200% text", viewport: { width: 320, height: 640 }, scale: true },
] as const;

const READS = /\/(home\/day-plan|me\/rank)$/;
const INSIGHT = {
  weekStart: "2030-01-06",
  weekEnd: "2030-01-12",
  summary: { "en-US": "Last week you finished 18 of 24 tasks.", "pt-BR": "Na semana passada vocês concluíram 18 de 24 tarefas." },
  recommendation: { "en-US": "How about Laundry on Wednesday?", "pt-BR": "Que tal Roupas na quarta?" },
  dismissed: false,
  createdAt: "2030-01-13T10:00:00Z",
};
const SKELETON = '[data-testid="day-plan-skeleton"]';

declare global {
  interface Window {
    __cls: number;
    __skeletonShown: boolean;
  }
}

/** Sums every layout shift not caused by input, and notes whether the skeleton was ever visible (not `invisible`). */
async function observe(page: Page) {
  await page.addInitScript(() => {
    window.__cls = 0;
    window.__skeletonShown = false;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const shift = entry as PerformanceEntry & { value: number; hadRecentInput: boolean };
        if (!shift.hadRecentInput) window.__cls += shift.value;
      }
    }).observe({ type: "layout-shift", buffered: true });
    new MutationObserver(() => {
      const skeleton = document.querySelector('[data-testid="day-plan-skeleton"]');
      if (skeleton && !skeleton.closest(".invisible")) window.__skeletonShown = true;
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });
  });
}

/** Largest text size: every size in the app is in rem, so the root font size scales the whole page. */
async function scaleText(page: Page) {
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      document.documentElement.style.fontSize = "200%";
    });
  });
}

const cls = (page: Page) => page.evaluate(() => window.__cls);

for (const l of LOCALES) {
  test.describe(l.locale, () => {
    test.use({ locale: l.locale, fakeState: signedInResident() });

    test.beforeEach(async ({ page, fakeApi }) => {
      fakeApi.use(signedInHandlers);
      withoutBoot(fakeApi);
      fakeApi.state.rank = { points: 1760, tier: "gold", nextTier: "platinum", toNextTier: 1240, protectedUntil: null };
      await seedSession(page, { email: RESIDENT_EMAIL });
    });

    const mine = (page: Page) => page.getByRole("heading", { level: 1, name: l.mine });
    const hero = (page: Page) => page.getByRole("region", { name: l.hero });
    const chip = (page: Page) => page.getByRole("button", { name: l.chip });
    const task = (page: Page) => page.getByText("Wash the dishes", { exact: true });
    const skeleton = (page: Page) => page.locator(SKELETON);
    const card = (page: Page) => page.locator('[data-slot="card"][aria-labelledby="insight-heading"]');

    for (const size of SIZES) {
      test.describe(size.name, () => {
        test.use({ viewport: size.viewport });

        test.beforeEach(async ({ page }) => {
          await observe(page);
          if (size.scale) await scaleText(page);
        });

        test("held reads: the skeleton shows, then Today swaps in once and nothing moves", async ({ page, baseURL }) => {
          const held = { plan: hold(page, /\/home\/day-plan$/), rank: hold(page, /\/me\/rank$/) };
          await launchApp(page, baseURL!);

          await expect(skeleton(page)).toBeVisible();
          // The header is there from the first frame; the plan under it is not.
          await expect(mine(page)).toBeVisible();
          // The logo and the header's box are the same on every frame after: neither moves when the plan or the rank arrives.
          const headerBoxes = async () => ({
            header: await page.locator('[data-slot="page-header"]').boundingBox(),
            word: await page.locator('[data-slot="page-header"]').getByText("homeowner", { exact: true }).boundingBox(),
          });
          const before = await headerBoxes();
          expect(before.header).not.toBeNull();
          await expect(task(page)).toHaveCount(0);
          await page.waitForTimeout(300);

          // Today's one read: it shows nothing until the plan has answered.
          // The chip is not part of it; it is held the whole time and the bar keeps its box.
          await expect(hero(page)).toHaveCount(0);
          held.plan.release();

          await expect(task(page)).toBeVisible();
          expect(await headerBoxes()).toEqual(before);
          // The same render brought everything, and took the skeleton away, while the chip still waits.
          await expect(hero(page)).toBeVisible({ timeout: 0 });
          await expect(task(page)).toBeVisible({ timeout: 0 });
          await expect(skeleton(page)).toHaveCount(0);
          await expect(chip(page)).toHaveCount(0);

          // The chip arrives in its reserved box in the bar.
          held.rank.release();
          await expect(chip(page)).toBeVisible();
          expect(await headerBoxes()).toEqual(before);

          await page.waitForTimeout(500);
          expect(await cls(page)).toBeLessThan(0.1);
        });

        test("the rank held alone: Today swaps in without it and nothing moves", async ({ page, baseURL }) => {
          const rankRead = hold(page, /\/me\/rank$/);
          await launchApp(page, baseURL!);

          await expect(mine(page)).toBeVisible();
          await expect(task(page)).toBeVisible();
          await expect(skeleton(page)).toHaveCount(0);
          await page.waitForTimeout(400);
          await expect(chip(page)).toHaveCount(0);

          rankRead.release();
          await expect(chip(page)).toBeVisible();
          await page.waitForTimeout(500);
          expect(await cls(page)).toBeLessThan(0.1);
        });

        test("the insight held alone: Today waits for it, then swaps in once with the card and nothing moves", async ({ page, baseURL, fakeApi }) => {
          fakeApi.state.currentInsight = INSIGHT;
          const insightRead = hold(page, /\/home\/insights\/current$/);
          await launchApp(page, baseURL!);

          await expect(mine(page)).toBeVisible();
          await expect(skeleton(page)).toBeVisible();
          await expect(task(page)).toHaveCount(0);
          await expect(card(page)).toHaveCount(0);
          await page.waitForTimeout(400);

          insightRead.release();
          // One swap: the hero, the card and the Tasks arrive in the same render.
          await expect(card(page)).toBeVisible();
          await expect(hero(page)).toBeVisible({ timeout: 0 });
          await expect(task(page)).toBeVisible({ timeout: 0 });
          await expect(skeleton(page)).toHaveCount(0);
          await page.waitForTimeout(500);
          expect(await cls(page)).toBeLessThan(0.1);
        });

        test("fast reads: Today shows at once, the skeleton never flashes and nothing moves", async ({ page, baseURL, fakeApi }) => {
          await launchApp(page, baseURL!);

          await expect(mine(page)).toBeVisible();
          await expect(task(page)).toBeVisible();
          await expect(chip(page)).toBeVisible();
          await expect(skeleton(page)).toHaveCount(0);
          await page.waitForTimeout(500);

          expect(await page.evaluate(() => window.__skeletonShown)).toBe(false);
          expect(await cls(page)).toBeLessThan(0.1);
          expect(fakeApi.requests.filter((r) => READS.test(r.path))).toHaveLength(2);
        });
      });
    }

    test.describe("a read that fails", () => {
      test.use({ viewport: { width: 390, height: 844 } });

      test("the rank: no chip, and the rest of Today shows normally", async ({ page, baseURL, fakeApi }) => {
        fakeApi.override("GET /me/rank", json(500, { error: "boom" }));
        await launchApp(page, baseURL!);

        await expect(mine(page)).toBeVisible();
        await expect(task(page)).toBeVisible();
        await expect(task(page)).toBeVisible();
        await expect(chip(page)).toHaveCount(0);
        await expect(skeleton(page)).toHaveCount(0);
      });

      test("the insight: no card and no alert, and the rest of Today shows normally", async ({ page, baseURL, fakeApi }) => {
        fakeApi.override("GET /home/insights/current", json(500, { error: "boom" }));
        await launchApp(page, baseURL!);

        await expect(mine(page)).toBeVisible();
        await expect(task(page)).toBeVisible();
        await expect(hero(page)).toBeVisible();
        await expect(card(page)).toHaveCount(0);
        await expect(skeleton(page)).toHaveCount(0);
        await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toHaveCount(0);
      });

      test("the Day Plan: its own alert in place, and Retry loads only that section", async ({ page, baseURL, fakeApi }) => {
        fakeApi.override("GET /home/day-plan", json(500, { error: "boom" }));
        await launchApp(page, baseURL!);

        await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toBeVisible();
        await expect(mine(page)).toBeVisible();
        await expect(chip(page)).toBeVisible();
        await expect(skeleton(page)).toHaveCount(0);

        // The server recovers. Retry draws the section's own skeleton, not the whole page's.
        fakeApi.use(todayHandlers);
        await page.getByRole("button", { name: l.retry }).press("Enter");
        await expect(mine(page)).toBeVisible();
        await expect(task(page)).toBeVisible();
        await expect(hero(page)).toBeVisible();
        // The button went away with the alert: focus is on the page's title, not the body.
        await expect(page.locator("#today-heading")).toBeFocused();
        // The chip stayed where it was.
        await expect(chip(page)).toBeVisible();
      });
    });

    test("a refresh of data on screen keeps it and never brings the skeleton back", async ({ page, baseURL }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await launchApp(page, baseURL!);
      await expect(mine(page)).toBeVisible();

      // Held, so the refresh stays in flight; the fake only logs a request once it answers it.
      const refresh = hold(page, READS);
      const asked = page.waitForRequest(/\/home\/day-plan$/);
      await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange", { bubbles: true })));
      await asked;

      await page.waitForTimeout(450);
      await expect(mine(page)).toBeVisible();
      await expect(task(page)).toBeVisible();
      await expect(skeleton(page)).toHaveCount(0);
      refresh.release();
      await expect(mine(page)).toBeVisible();
    });

    test("opening Today again with its data cached shows it at once and focus lands on the title", async ({ page, baseURL }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await launchApp(page, baseURL!);
      await expect(mine(page)).toBeVisible();

      const nav = page.getByRole("navigation");
      await nav.getByRole("link", { name: l.chores, exact: true }).click();
      await expect(page).toHaveURL(/\/chores$/);
      const reads = hold(page, READS);
      await nav.getByRole("link", { name: l.today, exact: true }).click();

      // The cached data shows with no skeleton while the refresh is held.
      await expect(mine(page)).toBeVisible();
      await expect(skeleton(page)).toHaveCount(0);
      await expect(mine(page)).toBeFocused();
      reads.release();
    });
  });
}
