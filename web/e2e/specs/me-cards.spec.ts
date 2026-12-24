import type { Page } from "@playwright/test";
import { test, expect } from "../fixtures";
import { signedInHandlers } from "../mocks/handlers/signedIn";
import { RESIDENT_EMAIL, signedInResident } from "../mocks/sampleHome";
import { seedSession } from "../mocks/session";
import { launchApp } from "../pages/launch";
import { tabs } from "../pages/tabs";

// What this covers, in pt-BR and English: the Me tab's rows (Baseline, Preferences, Restrictions, one for Appearance
// and language, Reminders, Account), each opening a Sheet and not a collapsible card; each row's caption (the
// artboard's own: Low on Friday and Sunday, "Altura"); focus back on the row when the Sheet closes; every change sent
// at once with Desfazer in a toast that writes the old value back (a Baseline day, a Restriction, Appearance,
// Language); the toast on a lasting Restriction that says its Responsibilities do not come back; the Restrictions
// Sheet's "{count} Chores need this" captions; the icon-only Preference choice keeping its names; a Baseline day's levels fitting at 320px; the last row clear of the Toast, which closes with the tab; and the Lembretes
// row. Labels are per locale because rows are found by role and name.

const LOCALES = [
  {
    locale: "pt-BR",
    me: "Eu",
    rows: ["Energia base", "Preferências", "Restrições", "Aparência e idioma", "Lembretes", "Conta"],
    baseline: "Energia base",
    restrictions: "Restrições",
    preferences: "Preferências",
    appearance: "Aparência e idioma",
    theme: "Aparência",
    language: "Idioma",
    reminders: "Lembretes",
    captions: { "Energia base": "Varia com o dia", Preferências: "Gosta de Cozinha", Restrições: "Abaixar-se", "Aparência e idioma": "Sistema · Português" },
    noChoreCaption: "Nenhum afazer exige",
    bendingCaption: "1 afazer exige",
    remindersOff: "Desligados",
    enable: "Ativar lembretes",
    kitchenGroup: "Cozinha",
    like: "Gosto",
    dislike: "Não gosto",
    monday: "segunda-feira",
    low: "Baixa",
    normal: "Normal",
    bending: "Abaixar-se",
    heights: "Altura",
    twoRestrictions: "2 restrições",
    saved: "Salvo.",
    undo: "Desfazer",
    close: "Fechar",
    added: "Restrição adicionada. As responsabilidades removidas não voltam.",
    account: "Conta",
    signedInAs: "Conectado como",
    dark: "Escuro",
    otherLanguage: "English",
    otherLanguageRow: "Theme and language",
    ownLanguage: "Português",
  },
  {
    locale: "en-US",
    me: "Me",
    rows: ["Baseline", "Preferences", "Restrictions", "Theme and language", "Reminders", "Account"],
    baseline: "Baseline",
    restrictions: "Restrictions",
    preferences: "Preferences",
    appearance: "Theme and language",
    theme: "Appearance",
    language: "Language",
    reminders: "Reminders",
    captions: { Baseline: "Varies by day", Preferences: "Likes Kitchen", Restrictions: "Bending", "Theme and language": "System · English" },
    noChoreCaption: "No Chore needs this",
    bendingCaption: "1 Chore needs this",
    remindersOff: "Off",
    enable: "Enable reminders",
    kitchenGroup: "Kitchen",
    like: "Like",
    dislike: "Dislike",
    monday: "Monday",
    low: "Low",
    normal: "Normal",
    bending: "Bending",
    heights: "Heights",
    twoRestrictions: "2 restrictions",
    saved: "Saved.",
    undo: "Undo",
    close: "Close",
    added: "Restriction added. Responsibilities it removed do not come back.",
    account: "Account",
    signedInAs: "Signed in as",
    dark: "Dark",
    otherLanguage: "Português",
    otherLanguageRow: "Aparência e idioma",
    ownLanguage: "English",
  },
] as const;

const undoButton = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

const requests = (fakeApi: { requests: { method: string; path: string; body?: unknown }[] }, method: string, path: string) =>
  fakeApi.requests.filter((r) => r.method === method && r.path === path);

for (const l of LOCALES) {
  test.describe(l.locale, () => {
    test.use({ locale: l.locale, viewport: { width: 390, height: 844 }, fakeState: signedInResident() });

    test.beforeEach(async ({ page, baseURL, fakeApi }) => {
      fakeApi.use(signedInHandlers);
      await seedSession(page, { email: RESIDENT_EMAIL });
      await launchApp(page, baseURL!);
      await page.getByRole("navigation").getByRole("link", { name: l.me, exact: true }).click();
    });

    test("every setting is a row that opens a Sheet, not a card that expands", async ({ page }) => {
      await expect(page.getByRole("dialog")).toHaveCount(0);
      for (const name of l.rows) {
        const row = tabs.me.row(page, name);
        await expect(row).toBeVisible();
        await expect(row).toHaveAttribute("aria-haspopup", "dialog");
        await expect(row).not.toHaveAttribute("aria-expanded", /.*/);
      }
      await tabs.me.open(page, l.baseline);
      await expect(page.getByRole("dialog")).toHaveCount(1);
    });

    test("keeps Me in the artboard's order: the plan rows, then Appearance, Reminders and Account", async ({ page }) => {
      // The Histórico moved to Lar, so Me has no link to Minhas conclusões any more.
      await expect(page.getByRole("link", { name: /^(My Completions|Minhas conclusões)/ })).toHaveCount(0);
      const targets = l.rows.map((n) => tabs.me.row(page, n));
      expect(targets).toHaveLength(6);
      const ys: number[] = [];
      for (const target of targets) ys.push((await target.boundingBox())!.y);
      expect(ys).toEqual([...ys].sort((a, b) => a - b));
      expect(new Set(ys).size).toBe(6);
    });

    test("each row says what it holds, in one line under its name", async ({ page }) => {
      for (const [name, caption] of Object.entries(l.captions)) await expect(tabs.me.row(page, name)).toContainText(caption);
    });

    test("every Restriction names how many Chores need it, and a Preference choice keeps its names as icons", async ({ page }) => {
      await tabs.me.open(page, l.restrictions);
      await expect(page.getByRole("switch", { name: l.bending })).toHaveAccessibleDescription(l.bendingCaption);
      await expect(page.getByRole("switch", { name: l.heights })).toHaveAccessibleDescription(l.noChoreCaption);
      await page.keyboard.press("Escape");

      await tabs.me.open(page, l.preferences);
      const kitchen = page.getByRole("radiogroup", { name: l.kitchenGroup, exact: true });
      await expect(kitchen.getByRole("radio", { name: l.like, exact: true })).toBeChecked();
      await expect(kitchen.getByRole("radio")).toHaveText(["", "", ""]);
      const box = (await kitchen.getByRole("radio", { name: l.dislike, exact: true }).boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
    });

    test("the Reminders row opens its Sheet, and with no subscription says Off", async ({ page }) => {
      await expect(tabs.me.row(page, l.reminders)).toContainText(l.remindersOff);
      await tabs.me.open(page, l.reminders);
      await expect(tabs.me.sheet(page, l.reminders).getByRole("button", { name: l.enable })).toBeVisible();
    });

    test("Escape closes the Sheet and focus returns to its row", async ({ page }) => {
      await tabs.me.open(page, l.restrictions);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(tabs.me.row(page, l.restrictions)).toBeFocused();
    });

    test("at 320px a Baseline day's three levels fit in their control", async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await tabs.me.open(page, l.baseline);
      const monday = tabs.me.day(page, l.monday);
      await expect(monday.getByRole("radio")).toHaveCount(3);
      expect(await monday.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    });

    test("at 320px every row's title shows whole", async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      expect(l.rows).toHaveLength(6);
      for (const name of l.rows) {
        const title = tabs.me.row(page, name).getByText(name, { exact: true });
        expect(await title.evaluate((el) => el.scrollWidth <= el.clientWidth), name).toBe(true);
      }
    });

    test("a Baseline day is sent at once and Desfazer sends the old value back for that day only", async ({ page, fakeApi }) => {
      await tabs.me.open(page, l.baseline);
      const monday = tabs.me.day(page, l.monday);
      await monday.getByRole("radio", { name: l.low, exact: true }).click();
      await expect(monday.getByRole("radio", { name: l.low, exact: true })).toBeChecked();
      await expect(page.getByText(l.saved, { exact: true })).toBeVisible();
      expect(requests(fakeApi, "PUT", "/me/baseline").map((r) => r.body)).toEqual([{ monday: 4 }]);

      await undoButton(page, l.undo).click();
      await expect(monday.getByRole("radio", { name: l.normal, exact: true })).toBeChecked();
      expect(requests(fakeApi, "PUT", "/me/baseline").map((r) => r.body)).toEqual([{ monday: 4 }, { monday: 8 }]);
    });

    test("a Baseline day's Toast closes by itself after 3 seconds and sends no second write", async ({ page, fakeApi }) => {
      await tabs.me.open(page, l.baseline);
      await tabs.me.day(page, l.monday).getByRole("radio", { name: l.low, exact: true }).click();
      await expect(page.getByText(l.saved, { exact: true })).toBeVisible();
      await expect(page.getByText(l.saved, { exact: true })).toHaveCount(0, { timeout: 4_000 });
      await page.waitForTimeout(300);
      expect(requests(fakeApi, "PUT", "/me/baseline").map((r) => r.body)).toEqual([{ monday: 4 }]);
    });

    for (const viewport of [
      { width: 390, height: 844 },
      { width: 320, height: 568 },
    ]) {
      test(`at ${viewport.width}px the last row scrolls clear of the Toast and opens, and the Toast stays on Me`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await tabs.me.open(page, l.appearance);
        await page.getByRole("radio", { name: l.dark, exact: true }).click();
        // Escape would close the Toast, the topmost layer, and not the Sheet.
        await page.getByRole("dialog").getByRole("button", { name: l.close, exact: true }).click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        const toast = page.locator('[data-slot="toast"]');
        await expect(toast).toBeVisible();

        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        const account = tabs.me.row(page, l.rows[5]);
        const row = (await account.boundingBox())!;
        expect(row.y + row.height).toBeLessThanOrEqual((await toast.boundingBox())!.y);
        await account.click();
        await expect(tabs.me.sheet(page, l.rows[5])).toBeVisible();
        // By the scrim, with the Toast inside the Sheet.
        // Radix listens for outside taps one task after the Sheet mounts, which a scripted click can beat.
        await expect(page.locator('[data-slot="sheet"] [data-slot="toast"]')).toBeVisible();
        await page.evaluate(() => new Promise((listening) => setTimeout(listening)));
        await page.mouse.click(10, 10);
        await expect(page.getByRole("dialog")).toHaveCount(0);

        await page.getByRole("navigation").getByRole("link").first().click();
        await expect(toast).toHaveCount(0);
      });
    }

    test("a Restriction is sent at once, saved with Desfazer, and Desfazer removes it", async ({ page, fakeApi }) => {
      await tabs.me.open(page, l.restrictions);
      const heights = page.getByRole("switch", { name: l.heights });
      await heights.click();
      await expect(heights).toBeChecked();
      expect(requests(fakeApi, "PUT", "/me/restrictions/heights")).toHaveLength(1);

      await undoButton(page, l.undo).click();
      await expect(heights).not.toBeChecked();
      expect(requests(fakeApi, "DELETE", "/me/restrictions/heights")).toHaveLength(1);
    });

    test.describe("with two Restrictions", () => {
      const state = signedInResident();
      state.profile.restrictions = ["heights", "bending"];
      test.use({ fakeState: state });

      test("the Restrictions row shows a count, not a caption the row would cut", async ({ page }) => {
        await expect(tabs.me.row(page, l.restrictions)).toContainText(l.twoRestrictions);
      });
    });

    test.describe("with a Chore this Resident is Responsible for", () => {
      const state = signedInResident();
      state.profile.restrictions = [];
      state.chores.find((chore) => chore.id === "chore-2")!.responsibleResidentId = "resident-1";
      test.use({ fakeState: state });

      test("adding a lasting Restriction says the removed Responsibilities do not come back, and Desfazer does not give them back", async ({ page, fakeApi }) => {
        await tabs.me.open(page, l.restrictions);
        await page.getByRole("switch", { name: l.bending }).click();
        await expect(page.getByText(l.added, { exact: true })).toBeVisible();
        expect(fakeApi.state.chores.find((chore) => chore.id === "chore-2")!.responsibleResidentId).toBeNull();

        await undoButton(page, l.undo).click();
        await expect(page.getByRole("switch", { name: l.bending })).not.toBeChecked();
        expect(requests(fakeApi, "DELETE", "/me/restrictions/bending")).toHaveLength(1);
        expect(fakeApi.state.chores.find((chore) => chore.id === "chore-2")!.responsibleResidentId).toBeNull();
      });
    });

    test("Appearance applies at once and Desfazer flips it back without a reload", async ({ page }) => {
      await page.evaluate(() => ((window as unknown as { alive: boolean }).alive = true));
      const html = page.locator("html");
      const before = await html.getAttribute("data-theme");
      expect(before).not.toBe("dark");
      await tabs.me.open(page, l.appearance);
      await page.getByRole("radio", { name: l.dark, exact: true }).click();
      await expect(html).toHaveAttribute("data-theme", "dark");

      await undoButton(page, l.undo).click();
      await expect(html).toHaveAttribute("data-theme", before!);
      expect(await page.evaluate(() => (window as unknown as { alive?: boolean }).alive)).toBe(true);
      expect(await page.evaluate(() => localStorage.getItem("homeowner.theme"))).not.toBe("dark");
    });

    test("Language switches at once, and Desfazer, now worded in the new language, writes the old one back", async ({ page }) => {
      await tabs.me.open(page, l.appearance);
      await page.getByRole("radio", { name: l.otherLanguage, exact: true }).click();
      await expect(tabs.me.sheet(page, l.otherLanguageRow)).toBeVisible();
      // Focus stays on the pressed segment while every label is reworded at once.
      await expect(page.getByRole("radio", { name: l.otherLanguage, exact: true })).toBeFocused();

      const undo = otherUndo(l.locale);
      await undoButton(page, undo).click();
      await expect(tabs.me.sheet(page, l.appearance)).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("lang", l.locale);
    });
  });
}

// 38 characters, as long as the one QA found squeezing the label (#1333).
const LONG_EMAIL = "qa-auth-202612220000-home2@example.com";
const withLongEmail = () => {
  const state = signedInResident();
  state.user!.email = LONG_EMAIL;
  return state;
};

for (const l of LOCALES) {
  test.describe(`${l.locale}, a long email`, () => {
    test.use({ locale: l.locale, viewport: { width: 320, height: 640 }, fakeState: withLongEmail() });

    test("at 320px the label breaks only between words and the whole email stays on screen", async ({ page, baseURL, fakeApi }) => {
      expect(LONG_EMAIL).toHaveLength(38);
      fakeApi.use(signedInHandlers);
      await seedSession(page, { email: LONG_EMAIL });
      await launchApp(page, baseURL!);
      await page.getByRole("navigation").getByRole("link", { name: l.me, exact: true }).click();
      await tabs.me.open(page, l.account);
      const dialog = page.getByRole("dialog");
      // The text is measured with a Range: the dd's own box hides what overflows it.
      const broken = await dialog.getByRole("term").evaluate((dt) => {
        const node = dt.firstChild!;
        return [...dt.textContent!.matchAll(/\S+/g)]
          .filter((word) => {
            const range = document.createRange();
            range.setStart(node, word.index);
            range.setEnd(node, word.index + word[0].length);
            return range.getClientRects().length > 1;
          })
          .map((word) => word[0]);
      });
      await expect(dialog.getByRole("term")).toHaveText(l.signedInAs);
      expect(broken).toEqual([]);
      const email = dialog.getByRole("definition");
      await expect(email).toHaveText(LONG_EMAIL);
      const box = await email.evaluate((dd) => {
        const range = document.createRange();
        range.selectNodeContents(dd);
        const rects = [...range.getClientRects()];
        return { left: Math.min(...rects.map((r) => r.left)), right: Math.max(...rects.map((r) => r.right)), row: dd.closest("dl")!.getBoundingClientRect().right };
      });
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(box.row + 0.5);
      expect(box.row).toBeLessThanOrEqual(320);
    });
  });
}

/** Desfazer after the language switched is in the other language. */
function otherUndo(locale: string): string {
  return locale === "pt-BR" ? "Undo" : "Desfazer";
}

