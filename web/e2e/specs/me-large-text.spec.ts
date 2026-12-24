import type { Locator, Page } from "@playwright/test";
import { test, expect } from "../fixtures";
import { signedInHandlers } from "../mocks/handlers/signedIn";
import { signedInResident } from "../mocks/sampleHome";
import { seedSession } from "../mocks/session";
import { launchApp } from "../pages/launch";
import { tabs } from "../pages/tabs";

// Me at 150% and 200% text, at 390px and 320px (#1462): every name, title and caption reads whole, a Preference
// control neither covers its name nor leaves the Sheet, and every Baseline level is inside the Sheet. The browser's
// default font size is raised (media queries and rem follow it); the last cases raise only the root size, as iOS
// Dynamic Type does.

// Long enough to be cut at 150% on one line.
const EMAIL = "qa-auth-202612220000-home2@example.com";
const LIKED = ["kitchen", "bathroom", "laundry", "floors"];

const state = signedInResident();
state.user!.email = EMAIL;
state.profile.preferences = Object.fromEntries(LIKED.map((id) => [id, "like"]));

const LOCALES = [
  { locale: "pt-BR", me: "Eu", base: "Energia base", pref: "Preferências" },
  { locale: "en-US", me: "Me", base: "Baseline", pref: "Preferences" },
] as const;

async function openMe(page: Page, baseURL: string, me: string) {
  await seedSession(page, { email: EMAIL });
  await launchApp(page, baseURL);
  await page.getByRole("navigation").getByRole("link", { name: me, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

/** Texts inside `root` that an ellipsis cuts, and words split over two lines. */
function unreadable(root: Locator, selector: string) {
  return root.locator(selector).evaluateAll((elements) =>
    elements.flatMap((el) => {
      const found = el.scrollWidth > el.clientWidth ? [`cut: ${el.textContent}`] : [];
      const node = el.firstChild!;
      // An email, or the name the fake makes from it, has no spaces to break at.
      for (const word of el.textContent!.matchAll(/\S+/g)) {
        if (word[0].length > 20) continue;
        const range = document.createRange();
        range.setStart(node, word.index);
        range.setEnd(node, word.index + word[0].length);
        if (range.getClientRects().length > 1) found.push(`split: ${word[0]}`);
      }
      return found;
    }),
  );
}

async function expectMeReadable(page: Page) {
  const header = page.getByRole("heading", { level: 1 }).locator("..");
  await expect(header.locator("h1, .body")).toHaveCount(2);
  expect(await unreadable(header, "h1, .body")).toEqual([]);
  const rows = page.locator('[data-slot="row"]');
  await expect(rows.first()).toBeVisible();
  expect(await rows.count()).toBeGreaterThanOrEqual(6);
  expect(await unreadable(page.locator("main"), '[data-slot="row"] :is(.body-strong, .caption)')).toEqual([]);
  // The tier badge leaves the initials in view. The frame is the header link's first child.
  const frame = header.locator("..").locator("> span").first();
  const avatar = (await frame.boundingBox())!;
  const emblem = (await frame.locator("svg").boundingBox())!;
  expect(emblem.width).toBeLessThanOrEqual(avatar.width / 3);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

/** Me, then its Preferences and Baseline Sheets, at whatever text size the page has. */
async function expectAllReadable(page: Page, l: (typeof LOCALES)[number]) {
  await expectMeReadable(page);
  await page.screenshot({ path: test.info().outputPath("me.png"), fullPage: true });

  await tabs.me.open(page, l.pref);
  const sheet = page.getByRole("dialog");
  const groups = sheet.getByRole("radiogroup");
  await expect(groups.first()).toBeVisible();
  expect(await groups.count()).toBeGreaterThanOrEqual(9);
  expect(await unreadable(sheet, "[role=radiogroup] ~ *, span > .body-strong, span > .caption")).toEqual([]);
  const covered = await groups.evaluateAll((controls) =>
    controls.flatMap((control) => {
      const row = control.parentElement!;
      const name = row.firstElementChild!.getBoundingClientRect();
      const box = control.getBoundingClientRect();
      const sheetBox = control.closest("[role=dialog]")!.getBoundingClientRect();
      const overlaps = box.left < name.right - 0.5 && box.right > name.left && box.top < name.bottom - 0.5 && box.bottom > name.top + 0.5;
      const outside = box.left < sheetBox.left || box.right > sheetBox.right;
      return overlaps || outside ? [`${control.getAttribute("aria-label")}: ${overlaps ? "over its name" : "outside the Sheet"}`] : [];
    }),
  );
  expect(covered).toEqual([]);
  // At 390px there is room for both, so no control drops under its name.
  if (page.viewportSize()!.width === 390) {
    const stacked = await groups.evaluateAll((controls) =>
      controls.filter((control) => control.getBoundingClientRect().top >= control.parentElement!.firstElementChild!.getBoundingClientRect().bottom).length,
    );
    expect(stacked).toBe(0);
  }
  await page.screenshot({ path: test.info().outputPath("preferences.png") });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await tabs.me.open(page, l.base);
  const radios = page.getByRole("dialog").getByRole("radio");
  await expect(radios).toHaveCount(21);
  const outside = await radios.evaluateAll((items) =>
    items.filter((item) => {
      const box = item.getBoundingClientRect();
      const sheetBox = item.closest("[role=dialog]")!.getBoundingClientRect();
      const control = item.parentElement!.getBoundingClientRect();
      return box.left < control.left || box.right > control.right || control.right > sheetBox.right - 1;
    }).length,
  );
  expect(outside).toBe(0);
  await page.screenshot({ path: test.info().outputPath("baseline.png") });
}

async function setDefaultFontSize(page: Page, size: number) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Page.enable");
  await cdp.send("Page.setFontSizes", { fontSizes: { standard: size, fixed: size } });
}

for (const l of LOCALES) {
  test.describe(l.locale, () => {
    test.use({ locale: l.locale, fakeState: state });

    for (const size of [24, 32]) {
      for (const width of [390, 320]) {
        test(`at ${size}px text and ${width}px, Me, Preferences and Baseline read whole`, async ({ page, baseURL, fakeApi }) => {
          await page.setViewportSize({ width, height: 844 });
          await setDefaultFontSize(page, size);
          fakeApi.use(signedInHandlers);
          await openMe(page, baseURL!, l.me);
          await expect(page.locator("html")).toHaveCSS("font-size", `${size}px`);
          await expectAllReadable(page, l);
        });
      }
    }

    for (const width of [390, 320]) {
      test(`at ${width}px with only the root size doubled, as iOS Dynamic Type does, Me, Preferences and Baseline read whole`, async ({ page, baseURL, fakeApi }) => {
        await page.setViewportSize({ width, height: 844 });
        fakeApi.use(signedInHandlers);
        await openMe(page, baseURL!, l.me);
        await page.evaluate(() => (document.documentElement.style.fontSize = "32px"));
        await expectAllReadable(page, l);
      });
    }
  });
}
