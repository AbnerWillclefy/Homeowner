import type { Page } from "@playwright/test";
import { test, expect } from "../fixtures";
import { json } from "../mocks/api";
import { onboardingHandlers } from "../mocks/handlers/onboarding";
import { homeHandlers } from "../mocks/handlers/home";
import { choresHandlers } from "../mocks/handlers/chores";
import { residentsHandlers } from "../mocks/handlers/residents";
import { todayHandlers } from "../mocks/handlers/today";
import { signedInResident } from "../mocks/sampleHome";
import { seedSession } from "../mocks/session";
import { launchApp } from "../pages/launch";

// A field's error on "Where do you live?" is clear of the sticky foot after Continue, on a small phone (#1432).
for (const l of [
  {
    locale: "pt-BR", next: "Continuar", join: /^Tenho um convite/, link: "Link do convite", name: "Nome do lar",
    notALink: "Este link não é um convite.",
  },
  {
    locale: "en-US", next: "Continue", join: /^I have an Invite/, link: "Invite link", name: "Home name",
    notALink: "This is not an Invite link.",
  },
] as const) {
  test.describe(`a refused field on the first screen, ${l.locale} at 320x568`, () => {
    test.use({ locale: l.locale, viewport: { width: 320, height: 568 }, fakeState: { ...signedInResident(), home: null, onboardingStored: "home" } });
    test.beforeEach(async ({ page, baseURL, fakeApi }) => {
      fakeApi.use(onboardingHandlers);
      fakeApi.use(homeHandlers);
      fakeApi.use(todayHandlers);
      fakeApi.use(residentsHandlers);
      fakeApi.use(choresHandlers);
      await seedSession(page);
      await launchApp(page, baseURL!);
      await expect(page).toHaveURL(/\/welcome\/home$/);
    });

    const choose = (page: Page) => page.getByRole("radio", { name: l.join }).check({ force: true });
    // The message, not the field: it is the last thing in it, so it is what the foot covers. The foot fades what is just above it.
    async function expectClearOfFoot(page: Page) {
      const message = page.locator("form [role=alert]").first();
      await expect(message).toBeVisible();
      await expect
        .poll(async () => {
          const box = (await message.boundingBox())!;
          const foot = (await page.locator('[data-slot="onboarding-foot"]').boundingBox())!;
          return box.y >= 0 && box.y + box.height <= foot.y - 8;
        })
        .toBe(true);
      if (process.env.SHOT) await page.screenshot({ path: `test-results/field-error-${l.locale}-${test.info().title.replace(/\W+/g, "-")}.png` });
    }

    for (const [name, value] of [["a text that is not a link", "abc def"], ["an empty link", ""]] as const) {
      test(name, async ({ page }) => {
        await choose(page);
        await page.getByLabel(l.link).fill(value);
        await page.getByRole("button", { name: l.next, exact: true }).click();
        await expect(page.getByText(l.notALink, { exact: true })).toBeVisible();
        await expectClearOfFoot(page);
      });
    }

    test("a used Invite link, whose answer comes after the tap", async ({ page, fakeApi }) => {
      fakeApi.override("POST /invites/abc123/accept", json(410, { error: "used" }));
      await choose(page);
      await page.getByLabel(l.link).fill("abc123");
      await page.getByRole("button", { name: l.next, exact: true }).click();
      await expectClearOfFoot(page);
    });

    test("a name over the limit, sent twice", async ({ page }) => {
      await page.getByLabel(l.name).fill("x".repeat(41));
      await page.getByRole("button", { name: l.next, exact: true }).click();
      await expectClearOfFoot(page);
      // Back at the top, Continue shows it again, though nothing about the refusal changed.
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.getByRole("button", { name: l.next, exact: true }).click();
      await expectClearOfFoot(page);
    });

    test("a field the server refuses, sent with Enter", async ({ page, fakeApi }) => {
      fakeApi.override("POST /home", json(400, { error: "invalid home", fields: { allocationTime: "invalid" } }));
      await page.getByLabel(l.name).press("Enter");
      await expectClearOfFoot(page);
    });

    test("at 200% text", async ({ page }) => {
      await choose(page);
      await page.addStyleTag({ content: "html { font-size: 200% }" });
      // Changed under a running app, the new size eases in: a device has it from the start, so wait it out.
      await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);
      await page.getByLabel(l.link).fill("abc def");
      await page.getByRole("button", { name: l.next, exact: true }).click();
      await expectClearOfFoot(page);
    });
  });
}
