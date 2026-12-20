import type { Page } from "@playwright/test";
import { test, expect } from "../fixtures";
import { json } from "../mocks/api";
import { signedInHandlers } from "../mocks/handlers/signedIn";
import { hold } from "../mocks/hold";
import { withoutBoot } from "../mocks/handlers/boot";
import { RESIDENT_EMAIL, signedInResident } from "../mocks/sampleHome";
import { seedSession } from "../mocks/session";
import { launchApp } from "../pages/launch";
import { shell } from "../pages/shell";
import type { Rank } from "../../src/domains/ranks/api/api";

// What this covers: the tier chip in Today's header, beside the microphone, where the Streak chip was. It names the
// tier and the way to the next one, opens the tier Sheet (the points, the bar, the five tiers and the rules), and
// focus comes back to it on close (Close and Escape). The protected, no-points and top-tier states each read their
// own line, a held read does not hold Today (the chip arrives in its reserved slot, 136px wide, and nothing moves),
// a rank that could not be read leaves no chip, and points that fell read like any other number: no loss word.
// Each test runs in pt-BR, at 390px, as most Residents use the app.

const GOLD: Omit<Rank, "seenTier"> = { points: 1760, tier: "gold", nextTier: "platinum", toNextTier: 1240, protectedUntil: null };
const chipOf = (page: Page) => page.getByRole("button", { name: /^Nível / });
const sheetOf = (page: Page) => page.getByRole("dialog", { name: "Seu nível" });
const heading = (page: Page) => page.getByRole("heading", { level: 1 }).first();

test.use({ locale: "pt-BR", viewport: { width: 390, height: 844 }, fakeState: signedInResident() });

test.beforeEach(async ({ page, fakeApi }) => {
  fakeApi.use(signedInHandlers);
  fakeApi.state.rank = GOLD;
  await seedSession(page, { email: RESIDENT_EMAIL });
});

test("the chip sits after the title, opens the Sheet, and focus returns on Close and on Escape", async ({ page, baseURL }) => {
  await launchApp(page, baseURL!);
  const chip = page.getByRole("button", { name: "Nível Ouro: faltam 1.240 pontos para o próximo nível", exact: true });
  await expect(chip).toBeVisible();
  await expect(chip).toContainText("Ouro");
  await expect(chip).toContainText("faltam 1.240");
  await expect(shell.todayTools(page).getByRole("button", { name: /^Nível / })).toBeVisible();
  const title = await heading(page).boundingBox();
  const box = await chip.boundingBox();
  expect(box!.x).toBeGreaterThan(title!.x + title!.width - 1);
  expect(box!.width).toBeGreaterThanOrEqual(120);
  expect(box!.height).toBeGreaterThanOrEqual(44);
  await expect(page.getByRole("button", { name: /^Sequência/ })).toHaveCount(0);

  await chip.click();
  const dialog = sheetOf(page);
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("1.760 pontos", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Faltam 1.240 pontos para Platina.", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("progressbar", { name: "Progresso até Platina" })).toHaveAttribute("aria-valuenow", "59");
  await expect(dialog.getByRole("list", { name: "Os cinco níveis" }).getByRole("listitem")).toHaveCount(5);
  await expect(dialog.getByText("Recusar uma tarefa nunca custa pontos, e dias fora também não.", { exact: true })).toBeVisible();

  await dialog.getByRole("button", { name: "Fechar", exact: true }).last().click();
  await expect(dialog).toBeHidden();
  await expect(chip).toBeFocused();

  await chip.click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(chip).toBeFocused();
});

test("the keyboard reaches the chip with Tab and Enter opens the Sheet", async ({ page, baseURL }) => {
  await launchApp(page, baseURL!);
  const chip = chipOf(page);
  await expect(chip).toBeVisible();
  for (let i = 0; i < 10 && !(await chip.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press("Tab");
  await expect(chip).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(sheetOf(page)).toBeVisible();
});

for (const [name, rank, sub, note] of [
  ["protected", { ...GOLD, protectedUntil: "2030-01-28" }, "até 28/01", "Protegido até 28/01: seus pontos não baixam até lá."],
  ["no points", { points: 0, tier: "bronze", nextTier: "silver", toNextTier: 500, protectedUntil: null }, "sem pontos", "Comece pela mais leve do plano. Sem pressa."],
  ["the top tier", { points: 9420, tier: "diamond", nextTier: null, toNextTier: null, protectedUntil: null }, "nível máximo", "Nível máximo. Seguir o plano, no seu ritmo, mantém você aqui."],
] as [string, Rank, string, string][]) {
  test(`${name}: the chip and the Sheet say it in their own line`, async ({ page, baseURL, fakeApi }) => {
    fakeApi.state.rank = rank;
    await launchApp(page, baseURL!);
    await expect(chipOf(page)).toContainText(sub);
    await chipOf(page).click();
    await expect(sheetOf(page).getByText(note, { exact: true })).toBeVisible();
    if (rank.nextTier === null) await expect(sheetOf(page).getByRole("progressbar")).toHaveCount(0);
  });
}

test("points that fell read like any other number: the same chip, no loss word", async ({ page, baseURL, fakeApi }) => {
  fakeApi.state.rank = { ...GOLD, points: 1480, toNextTier: 1520 };
  await launchApp(page, baseURL!);
  const chip = chipOf(page);
  await expect(chip).toContainText("faltam 1.520");
  expect(await chip.evaluate((el) => el.className)).not.toMatch(/danger|warning/);
  await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toHaveCount(0);
  await chip.click();
  await expect(sheetOf(page)).not.toContainText(/perdeu|perdi|caiu|queda/i);
});

test("while the rank is held Today shows without it, and the chip arrives in the header's reserved slot", async ({ page, baseURL, fakeApi }) => {
  withoutBoot(fakeApi);
  const rank = hold(page, /\/me\/rank$/);
  await launchApp(page, baseURL!);
  await expect(heading(page)).toBeVisible();
  const slot = shell.todayTools(page).locator('[data-slot="rank"]');
  await expect(slot).toBeVisible();
  const before = await slot.boundingBox();
  expect(before!.width).toBeCloseTo(136, 0);
  await expect(chipOf(page)).toHaveCount(0);

  rank.release();
  await expect(chipOf(page)).toBeVisible();
  const after = await slot.boundingBox();
  expect(after).toEqual(before);
});

test("a rank that could not be read leaves no chip and no alert", async ({ page, baseURL, fakeApi }) => {
  fakeApi.override("GET /me/rank", json(500, { error: "boom" }));
  await launchApp(page, baseURL!);
  await expect(page.getByText("Wash the dishes", { exact: true })).toBeVisible();
  await expect(chipOf(page)).toHaveCount(0);
  await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toHaveCount(0);
});
