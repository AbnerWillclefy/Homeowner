import { test, expect } from "../fixtures";
import { signedInHandlers } from "../mocks/handlers/signedIn";
import { RESIDENT_EMAIL, signedInResident } from "../mocks/sampleHome";
import { seedSession } from "../mocks/session";
import { launchApp } from "../pages/launch";
import { shell, TABS } from "../pages/shell";

// What this covers: the page header that replaced the top bar. Every tab opens with its one h1 (Bedrock's PageHeader; on Me, the person's name)
// (the logo is gone) and the place focus lands on when the tab opens; Today's header also holds the Streak and the
// voice microphone, which no other tab has (the Energy is on the hero card below it), and at 320px in pt-BR neither
// leaves the screen. In pt-BR.

const TITLES: Record<(typeof TABS)[number], string> = { Today: "Hoje", Chores: "Afazeres", Home: "Seu lar", Me: "resident" };
const LABELS: Record<(typeof TABS)[number], string> = { Today: "Hoje", Chores: "Afazeres", Home: "Lar", Me: "Eu" };

test.use({ locale: "pt-BR", fakeState: signedInResident() });

test.beforeEach(async ({ page, fakeApi }) => {
  fakeApi.use(signedInHandlers);
  fakeApi.state.streak = 5;
  await seedSession(page, { email: RESIDENT_EMAIL });
});

test("every tab has its title as the page's one h1, and no logo", async ({ page, baseURL }) => {
  await launchApp(page, baseURL!);
  for (const name of TABS) {
    await page.getByRole("navigation").getByRole("link", { name: LABELS[name], exact: true }).click();
    await expect(shell.title(page, TITLES[name])).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(shell.logo(page)).toHaveCount(0);
  }
});

test("focus lands on the tab's title when it opens", async ({ page, baseURL }) => {
  await launchApp(page, baseURL!);
  // A first pass loads every tab; on the second each shows its title at once.
  for (const pass of [1, 2]) {
    for (const name of TABS.slice(1)) {
      await page.getByRole("navigation").getByRole("link", { name: LABELS[name], exact: true }).click();
      await expect(shell.title(page, TITLES[name])).toBeVisible();
      if (pass === 2) await expect(shell.title(page, TITLES[name])).toBeFocused();
    }
    await page.getByRole("navigation").getByRole("link", { name: LABELS.Today, exact: true }).click();
    await expect(shell.title(page, TITLES.Today)).toBeVisible();
  }
});

test("only Today's header has the Streak and the microphone", async ({ page, baseURL }) => {
  await launchApp(page, baseURL!);
  const tools = shell.todayTools(page);
  await expect(tools.getByRole("button", { name: /^Sequência: / })).toBeVisible();
  const mic = (scope: typeof page | typeof tools) => scope.locator('[data-slot="voice"]').getByRole("button");
  await expect(mic(tools)).toBeVisible();
  for (const name of TABS.filter((tab) => tab !== "Today")) {
    await page.getByRole("navigation").getByRole("link", { name: LABELS[name], exact: true }).click();
    await expect(shell.title(page, TITLES[name])).toBeVisible();
    await expect(page.getByRole("button", { name: /^Sequência: / })).toHaveCount(0);
    await expect(mic(page)).toHaveCount(0);
  }
});

test.describe("375px and 390px", () => {
  for (const width of [375, 390]) {
    test(`${width}px: Today's title stays on one line beside the Streak and the microphone`, async ({ page, baseURL, fakeApi }) => {
      await page.setViewportSize({ width, height: 812 });
      fakeApi.state.streak = 12;
      await launchApp(page, baseURL!);
      const buttons = shell.todayTools(page).getByRole("button");
      await expect(buttons).toHaveCount(2);
      await expect(shell.title(page, TITLES.Today)).toBeVisible();
      const oneLine = await page
        .getByRole("heading", { level: 1 })
        .evaluate((h) => h.getBoundingClientRect().height <= parseFloat(getComputedStyle(h).lineHeight) + 1);
      expect(oneLine).toBe(true);
      for (const button of await buttons.all()) {
        const box = (await button.boundingBox())!;
        expect(box.x + box.width).toBeLessThanOrEqual(width);
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.height).toBeGreaterThanOrEqual(44);
      }
    });
  }
});

test.describe("320px", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("Today's tools stay on screen with no sideways scroll, each at least 44px", async ({ page, baseURL }) => {
    await launchApp(page, baseURL!);
    const buttons = shell.todayTools(page).getByRole("button");
    await expect(buttons).toHaveCount(2);
    for (const button of await buttons.all()) {
      const box = (await button.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(320);
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    await expect(shell.title(page, TITLES.Today)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });

  test("at 200% text nothing leaves the screen", async ({ page, baseURL }) => {
    await launchApp(page, baseURL!);
    await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
    const buttons = shell.todayTools(page).getByRole("button");
    await expect(buttons).toHaveCount(2);
    for (const button of await buttons.all()) {
      const box = (await button.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(320);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

test.describe("320px, hero card", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  // The old top bar's one-row check, moved to where the Energy now is: the card holds its question and its chip inside the screen.
  for (const [name, checkIn] of [
    ["asking the question", { date: "2030-01-15", checkedIn: false, level: null, restrictions: [] }],
    ["with the Energizado chip", { date: "2030-01-15", checkedIn: true, level: "energized", restrictions: [] }],
  ] as const) {
    test(`${name}: nothing scrolls sideways`, async ({ page, baseURL, fakeApi }) => {
      fakeApi.state.checkIn = { ...checkIn, restrictions: [] };
      await launchApp(page, baseURL!);
      const hero = page.getByRole("region", { name: "Seu dia" });
      // An unchecked day opens the dialog by itself; Not now leaves the card asking.
      if (!checkIn.checkedIn) {
        await expect(page.getByRole("dialog")).toBeVisible();
        await page.keyboard.press("Escape");
      }
      await expect(hero).toBeVisible();
      const box = (await hero.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(320);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });
  }
});

test.describe("with no Home", () => {
  test.use({ fakeState: { onboardingStored: "done" } });

  test("each step of Create your Home has the screen's one h1", async ({ page, baseURL }) => {
    const h1 = page.getByRole("heading", { level: 1 });
    await launchApp(page, baseURL!);
    await expect(h1).toHaveCount(1);
    await expect(h1).toHaveText(/lar/i);
    await page.getByRole("button", { name: "Próximo: sobre o seu lar" }).click();
    await expect(h1).toHaveText("Sobre o seu lar");
    await page.getByRole("button", { name: "Pular e adicionar afazeres depois" }).click();
    await expect(h1).toHaveText("Revise os seus afazeres");
    await expect(h1).toHaveCount(1);
  });
});
