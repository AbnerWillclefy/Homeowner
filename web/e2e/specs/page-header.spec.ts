import { test, expect } from "../fixtures";
import { signedInHandlers } from "../mocks/handlers/signedIn";
import { RESIDENT_EMAIL, signedInResident } from "../mocks/sampleHome";
import { seedSession } from "../mocks/session";
import { launchApp } from "../pages/launch";
import { shell, TABS } from "../pages/shell";

// What this covers: the page header that replaced the top bar. Every tab opens with its one h1 (Bedrock's PageHeader; on Me, the person's name)
// and the place focus lands on when the tab opens. Today's header draws the logo, not its title: its one h1 ("Hoje") is hidden, and no
// date is drawn. It also holds the tier chip and the voice microphone, which no other tab has, and at 320px in pt-BR neither
// leaves the screen: below 340px the logo's word is hidden and only the house stays. In pt-BR.

const TITLES: Record<(typeof TABS)[number], string> = { Today: "Hoje", Chores: "Afazeres", Home: "Seu lar", Me: "resident" };
const LABELS: Record<(typeof TABS)[number], string> = { Today: "Hoje", Chores: "Afazeres", Home: "Lar", Me: "Eu" };

test.use({ locale: "pt-BR", fakeState: signedInResident() });

test.beforeEach(async ({ page, fakeApi }) => {
  fakeApi.use(signedInHandlers);
  
  await seedSession(page, { email: RESIDENT_EMAIL });
});

test("every tab has its title as the page's one h1; Today draws the logo over a hidden one", async ({ page, baseURL }) => {
  await launchApp(page, baseURL!);
  for (const name of TABS) {
    await page.getByRole("navigation").getByRole("link", { name: LABELS[name], exact: true }).click();
    await expect(shell.title(page, TITLES[name])).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(shell.logo(page)).toHaveCount(0);
    const header = page.locator('[data-slot="page-header"]');
    if (name === "Today") {
      await expect(header.getByText("homeowner", { exact: true })).toBeVisible();
      const box = (await shell.title(page, TITLES[name]).boundingBox())!;
      expect(box.width).toBeLessThanOrEqual(1);
      expect(box.height).toBeLessThanOrEqual(1);
    } else {
      await expect(header.getByText("homeowner")).toHaveCount(0);
      expect((await shell.title(page, TITLES[name]).boundingBox())!.width).toBeGreaterThan(1);
    }
  }
});

test("focus lands on the tab's title when it opens", async ({ page, baseURL }) => {
  await launchApp(page, baseURL!);
  // A first pass loads every tab; on the second each shows its title at once.
  for (const pass of [1, 2]) {
    // Today is already open when a pass starts, so it is checked on the trailing click.
    for (const name of TABS.slice(1)) {
      await page.getByRole("navigation").getByRole("link", { name: LABELS[name], exact: true }).click();
      await expect(shell.title(page, TITLES[name])).toBeVisible();
      if (pass === 2) await expect(shell.title(page, TITLES[name])).toBeFocused();
    }
    await page.getByRole("navigation").getByRole("link", { name: LABELS.Today, exact: true }).click();
    await expect(shell.title(page, TITLES.Today)).toBeVisible();
    if (pass === 2) await expect(shell.title(page, TITLES.Today)).toBeFocused();
  }
});

test("only Today's header has the tier chip and the microphone", async ({ page, baseURL }) => {
  await launchApp(page, baseURL!);
  const tools = shell.todayTools(page);
  await expect(tools.getByRole("button", { name: /^Nível / })).toBeVisible();
  const mic = (scope: typeof page | typeof tools) => scope.locator('[data-slot="voice"]').getByRole("button");
  await expect(mic(tools)).toBeVisible();
  for (const name of TABS.filter((tab) => tab !== "Today")) {
    await page.getByRole("navigation").getByRole("link", { name: LABELS[name], exact: true }).click();
    await expect(shell.title(page, TITLES[name])).toBeVisible();
    await expect(page.getByRole("button", { name: /^Nível / })).toHaveCount(0);
    await expect(mic(page)).toHaveCount(0);
  }
});

test.describe("375px and 390px", () => {
  for (const width of [375, 390]) {
    test(`${width}px: Today's wordmark stays on one line, ahead of the tier chip and the microphone`, async ({ page, baseURL }) => {
      await page.setViewportSize({ width, height: 812 });
      await launchApp(page, baseURL!);
      const buttons = shell.todayTools(page).getByRole("button");
      await expect(buttons).toHaveCount(2);
      await expect(shell.title(page, TITLES.Today)).toBeVisible();
      const word = page.locator('[data-slot="page-header"]').getByText("homeowner", { exact: true });
      await expect(word).toBeVisible();
      expect(await word.evaluate((el) => el.getBoundingClientRect().height <= parseFloat(getComputedStyle(el).lineHeight) + 1)).toBe(true);
      const wordBox = (await word.boundingBox())!;
      expect(wordBox.x + wordBox.width).toBeLessThanOrEqual((await buttons.first().boundingBox())!.x);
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
    // Below 340px only the house stays; the h1 still names the screen.
    const header = page.locator('[data-slot="page-header"]');
    await expect(header.getByText("homeowner", { exact: true })).toBeHidden();
    const house = (await header.locator("svg").first().boundingBox())!;
    expect(house.x).toBeGreaterThanOrEqual(0);
    expect(house.x + house.width).toBeLessThanOrEqual((await buttons.first().boundingBox())!.x);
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

  // The card holds its figure and its line inside the screen.
  test("nothing scrolls sideways", async ({ page, baseURL }) => {
    await launchApp(page, baseURL!);
    const hero = page.getByRole("region", { name: "Seu dia" });
    await expect(hero).toBeVisible();
    const box = (await hero.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

// The date is gone from the header, whatever the plan's day.
test.describe("no date in the header", () => {
  const state = signedInResident();
  state.dayPlan!.date = "2030-09-22";
  test.use({ fakeState: state });

  for (const width of [390, 320]) {
    test(`${width}px: Today draws no date`, async ({ page, baseURL }) => {
      await page.setViewportSize({ width, height: 812 });
      await launchApp(page, baseURL!);
      await expect(shell.todayTools(page).getByRole("button")).toHaveCount(2);
      await expect(page.getByText("Domingo, 22 de setembro")).toHaveCount(0);
    });
  }
});
