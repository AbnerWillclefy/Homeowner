import type { Locator, Page } from "@playwright/test";
import { test, expect } from "../fixtures";
import { signedInHandlers } from "../mocks/handlers/signedIn";
import { tasksHandlers } from "../mocks/handlers/tasks";
import { RESIDENT_EMAIL, signedInResident } from "../mocks/sampleHome";
import { seedSession } from "../mocks/session";
import { launchApp } from "../pages/launch";
import { tabs } from "../pages/tabs";

// The focus ring on the production CSS: a control reached with Tab shows a 2px solid ring in the `focus` colour, and a
// mouse click shows none. jsdom builds no CSS, so only a browser sees one utility cancel another.

/** Presses Tab until `target` has focus. */
async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible();
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((el) => el === document.activeElement)) return;
  }
  throw new Error("Tab never reached the control");
}

async function expectRing(target: Locator, pseudo: string | null = null, token = "--color-focus") {
  const ring = () =>
    target.evaluate((el, [pseudoElement, colour]) => {
      const probe = document.body.appendChild(document.createElement("i"));
      probe.style.color = `var(${colour})`;
      const focus = getComputedStyle(probe).color;
      probe.remove();
      const style = getComputedStyle(el, pseudoElement);
      return `${style.outlineStyle} ${style.outlineWidth} ${style.outlineColor === focus ? "focus colour" : style.outlineColor}`;
    }, [pseudo, token] as const);
  // Polled: the controls' transition duration covers the outline, so the colour fades in.
  await expect.poll(ring).toBe("solid 2px focus colour");
}

/** The ring is drawn inside `container`'s box, so an `overflow` there cannot cut it. */
async function expectUncut(target: Locator, container: string) {
  const cut = await target.evaluate((el, selector) => {
    const style = getComputedStyle(el);
    const grow = parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth);
    const r = el.getBoundingClientRect();
    const box = el.closest(selector)!.getBoundingClientRect();
    return Math.max(box.left - (r.left - grow), r.right + grow - box.right, box.top - (r.top - grow), r.bottom + grow - box.bottom);
  }, container);
  expect(cut).toBeLessThanOrEqual(0.5);
}

const nav = (page: Page, name: string) => page.getByRole("navigation").getByRole("link", { name, exact: true });

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(colorScheme, () => {
    test.use({ colorScheme, fakeState: signedInResident() });

    test.beforeEach(async ({ page, baseURL, fakeApi }) => {
      fakeApi.use(signedInHandlers);
      fakeApi.use(tasksHandlers);
      await seedSession(page, { email: RESIDENT_EMAIL });
      await launchApp(page, baseURL!);
    });

    test("a Button", async ({ page }) => {
      await nav(page, "Home").click();
      await tabs.home.leave(page).click();
      const cancel = page.getByRole("button", { name: "Cancel", exact: true });
      // The Dialog focuses Cancel itself, after a mouse click: leave it and come back on the keyboard.
      await page.keyboard.press("Tab");
      await tabTo(page, cancel);
      await expectRing(cancel);
    });

    test("a Row", async ({ page }) => {
      await nav(page, "Home").click();
      await tabTo(page, tabs.home.settingsRow(page));
      await expectRing(tabs.home.settingsRow(page));
      await expectUncut(tabs.home.settingsRow(page), '[data-slot="list"]');
    });

    test("a chip in a sideways strip", async ({ page }) => {
      await page.getByRole("navigation").getByRole("link", { name: "Home", exact: true }).click();
      await tabs.home.choresRow(page).click();
      const strip = page.getByRole("group", { name: "Filter by category" });
      const first = strip.getByRole("button").first();
      await tabTo(page, first);
      await expectRing(first);
      await expectUncut(first, '[role="group"]');
    });

    test("a Switch, and no ring after a click", async ({ page }) => {
      await nav(page, "Me").click();
      await tabs.me.open(page, "Restrictions");
      const bending = tabs.me.bending(page);
      await bending.click();
      await expect(bending).toBeFocused();
      expect(await bending.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("none");
      await page.keyboard.press("Shift+Tab");
      await tabTo(page, bending);
      await expectRing(bending);
    });

    test("a Task card, whose ring is on ::after", async ({ page }) => {
      const title = page.getByRole("button", { name: "Wash the dishes", exact: true });
      await tabTo(page, title);
      await expectRing(title, "::after");
    });
  });
}

// The focus colour is 1:1 on the light hero: a control there is ringed in the hero's text colour.
test("a button on the hero", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  const back = page.getByRole("button", { name: "Back", exact: true });
  await tabTo(page, back);
  await expectRing(back, null, "--on-hero");
});
