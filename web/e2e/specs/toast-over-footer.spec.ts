import type { Locator, Page } from "@playwright/test";
import { test, expect } from "../fixtures";
import { signedInHandlers } from "../mocks/handlers/signedIn";
import { tasksHandlers } from "../mocks/handlers/tasks";
import { RESIDENT_EMAIL, signedInResident } from "../mocks/sampleHome";
import { seedSession } from "../mocks/session";
import { launchApp } from "../pages/launch";
import { tabs } from "../pages/tabs";

// What this covers: a Toast on screen over a Sheet with a footer of one button (Account) and of two (the join prompt)
// leaves every footer button tappable, on two phones, on a short screen (standing in for the open keyboard), at 200%
// text and on the desktop side panel. jsdom has no layout, so only a browser can say this.

const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 320, height: 568 },
  { width: 390, height: 420 },
  { width: 1280, height: 800 },
];

/** Whether a tap at the middle of the button lands on it, and not on something drawn over it or off the screen. */
const tappable = (button: Locator) =>
  button.evaluate((el) => {
    el.scrollIntoView({ block: "nearest" });
    const { left, top, width, height } = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(left + width / 2, top + height / 2));
  });

const SHEETS = [
  {
    name: "one button",
    buttons: 1,
    async open(page: Page) {
      await page.getByRole("navigation").getByRole("link", { name: "Eu", exact: true }).click();
      await tabs.me.open(page, "Aparência e idioma");
      await page.getByRole("radio", { name: "Escuro", exact: true }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Fechar", exact: true }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await tabs.me.open(page, "Conta");
    },
  },
  {
    name: "two buttons",
    buttons: 2,
    async open(page: Page) {
      await page.getByRole("button", { name: "Recusar Wash the dishes" }).click();
      await page.evaluate(() => {
        location.hash = "#invite=abc123";
      });
    },
  },
];

test.use({ locale: "pt-BR", fakeState: signedInResident() });

for (const viewport of VIEWPORTS) {
  for (const sheet of SHEETS) {
    for (const text of ["100%", "200%"]) {
      test(`${viewport.width}x${viewport.height}, ${text} text: the Toast covers no button of a footer with ${sheet.name}`, async ({ page, baseURL, fakeApi }) => {
        fakeApi.use(signedInHandlers);
        fakeApi.use(tasksHandlers);
        await page.setViewportSize(viewport);
        await seedSession(page, { email: RESIDENT_EMAIL });
        await launchApp(page, baseURL!);
        await sheet.open(page);
        // After opening: the page behind, where large text can put a row under the Toast, is not what is tested.
        await page.addStyleTag({ content: `html { font-size: ${text}; }` });
        const panel = page.locator('[data-slot="sheet"]');
        const toast = panel.locator('[data-slot="toast"]');
        await expect(toast).toBeVisible();
        const buttons = panel.locator("footer button");
        await expect(buttons).toHaveCount(sheet.buttons);
        // The drawer slides in.
        await expect.poll(async () => {
          await panel.evaluate((el) => Promise.allSettled(el.getAnimations({ subtree: true }).map((a) => a.finished)));
          return (await panel.boundingBox())!.y + (await panel.boundingBox())!.height;
        }).toBeLessThanOrEqual(viewport.height + 1);

        // Before any scroll: the join prompt (the two buttons) scrolls as one and must still show the whole Toast on opening.
        if (sheet.buttons === 2) await expect(toast).toBeInViewport({ ratio: 0.99 });
        for (const button of await buttons.all()) expect(await tappable(button), await button.innerText()).toBe(true);
        // Whole at normal text. At 200% on a short screen not everything fits, and the Toast's box scrolls.
        await expect(toast).toBeInViewport(text === "100%" ? { ratio: 0.99 } : {});
      });
    }
  }
}

// A footer Sheet with a field: the Histórico's correction, with the Toast of the correction before still on screen.
for (const [width, height, text, shown] of [
  [390, 420, "100%", 0.99],
  [320, 420, "100%", 0.99],
  [320, 568, "200%", 0.9],
] as const) {
  test(`${width}x${height}, ${text} text: a docked Toast leaves the focused field on screen`, async ({ page, baseURL, fakeApi }) => {
    fakeApi.use(signedInHandlers);
    fakeApi.state.residents![0]!.completions = [{ id: "a1", choreName: "Wash the dishes", category: "kitchen", completedAt: "2030-01-15T12:15:42Z" }];
    await page.clock.setFixedTime(new Date("2030-01-15T10:30:00-03:00"));
    await page.setViewportSize({ width, height: 844 });
    await seedSession(page, { email: RESIDENT_EMAIL });
    await launchApp(page, baseURL!);
    await page.getByRole("navigation").getByRole("link", { name: "Lar", exact: true }).click();
    await page.getByRole("button", { name: /^Histórico/ }).click();
    const entry = page.getByRole("dialog", { name: "Histórico" }).getByRole("button", { name: /^Wash the dishes/ });
    const panel = page.getByRole("dialog", { name: "Corrigir conclusão" });
    await entry.click();
    await panel.getByRole("radio", { name: "Bruna Souza" }).check({ force: true });
    await panel.getByRole("button", { name: "Salvar" }).click();
    await expect(panel).toHaveCount(0);
    await entry.click();
    const toast = panel.locator('[data-slot="toast"]');
    await expect(toast).toBeVisible();
    await page.addStyleTag({ content: `html { font-size: ${text}; }` });
    await page.setViewportSize({ width, height });
    const field = panel.locator("input").first();
    await field.focus();

    await expect(field).toBeInViewport({ ratio: shown });
    await expect(toast).toBeInViewport(text === "100%" ? { ratio: 0.99 } : {});
    expect(await tappable(panel.locator("footer button"))).toBe(true);

    // Reachable by keyboard from its new place too (#1344).
    const undo = toast.getByRole("button", { name: "Desfazer" });
    const focused = () => undo.evaluate((button) => button === document.activeElement);
    for (let presses = 0; presses < 20 && !(await focused()); presses++) await page.keyboard.press("Tab");
    await expect(undo).toBeFocused();
    await page.keyboard.press("F8");
    await expect(page.getByRole("region", { name: "Mensagens" }).getByRole("list")).toBeFocused();
  });
}
