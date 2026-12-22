import type { Page } from "@playwright/test";
import { test, expect } from "../fixtures";
import { catalogHandlers } from "../mocks/handlers/catalog";
import { signedInHandlers } from "../mocks/handlers/signedIn";
import { RESIDENT_EMAIL, signedInResident } from "../mocks/sampleHome";
import { seedSession } from "../mocks/session";
import { launchApp, visit } from "../pages/launch";

// What this covers, in pt-BR: the in-app ways up (back links, "Agora não", the saves that return) do not push history,
// so the device's Back never reopens the screen just left, a screen opened by its address still has a working way up,
// and focus returns to what opened the screen.

const state = signedInResident();
state.user.nickname = "Abner";
state.dayPlan!.others = [
  {
    residentId: "resident-2",
    tasks: state.dayPlan!.others[0]!.tasks,
    done: [{ id: "task-done", choreName: "Vacuum the living room", completedAt: "2030-01-15T11:40:00Z", category: "floors", with: [] }],
  },
];

test.use({ locale: "pt-BR", viewport: { width: 390, height: 844 }, fakeState: state });

test.beforeEach(async ({ page, fakeApi }) => {
  fakeApi.use(signedInHandlers);
  fakeApi.use(catalogHandlers);
  await seedSession(page, { email: RESIDENT_EMAIL });
});

const tab = (page: Page, name: string) => page.getByRole("navigation").getByRole("link", { name, exact: true });
const up = (page: Page, name: string) => page.getByRole("main").getByRole("link", { name, exact: true });
const path = (page: Page) => new URL(page.url()).pathname;
/** The path once the address says it, so a check never reads the screen being left. */
const expectPath = (page: Page, expected: string) => expect.poll(() => path(page)).toBe(expected);

async function openRanking(page: Page, baseURL: string | undefined) {
  await launchApp(page, baseURL!);
  await tab(page, "Eu").click();
  await page.locator("#me-ranking-row").click();
  await expectPath(page, "/ranking");
}

async function openNickname(page: Page, baseURL: string | undefined) {
  await openRanking(page, baseURL);
  await page.getByRole("link", { name: "Mudar apelido ou sair do ranking" }).click();
  await expectPath(page, "/ranking/nickname");
}

test("back links go up: the device's Back then leaves, and focus returns at each level", async ({ page, baseURL }) => {
  await openNickname(page, baseURL);
  await up(page, "Ranking").click();
  await expectPath(page, "/ranking");
  await expect(page.getByRole("link", { name: "Mudar apelido ou sair do ranking" })).toBeFocused();
  await page.goBack();
  await expectPath(page, "/me");

  await page.locator("#me-ranking-row").click();
  await up(page, "Eu").click();
  await expectPath(page, "/me");
  await expect(page.locator("#me-ranking-row")).toBeFocused();
  await page.goBack();
  await expectPath(page, "/");
});

test("a focus handed back is used once: coming to Me again does not steal focus", async ({ page, baseURL }) => {
  await openRanking(page, baseURL);
  await up(page, "Eu").click();
  await expect(page.locator("#me-ranking-row")).toBeFocused();
  await tab(page, "Hoje").click();
  await tab(page, "Eu").click();
  await expect(page.locator("#me-ranking-row")).toBeVisible();
  // Focus is handed out a frame late: wait two before reading who has it.
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
});

test("saving the nickname goes up", async ({ page, baseURL }) => {
  await openNickname(page, baseURL);
  await page.getByRole("textbox", { name: "Apelido" }).fill("LavaTudo");
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expectPath(page, "/ranking");
  await expect(page.getByRole("link", { name: "Mudar apelido ou sair do ranking" })).toBeFocused();
  await page.goBack();
  await expectPath(page, "/me");
});

test("saving the name goes up", async ({ page, baseURL }) => {
  await launchApp(page, baseURL!);
  await tab(page, "Eu").click();
  await page.locator("#me-header-link").click();
  await page.getByLabel("Nome", { exact: true }).fill("Bia Costa");
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expectPath(page, "/me");
  await expect(page.locator("#me-header-link")).toBeFocused();
  await page.goBack();
  await expectPath(page, "/");
});

test("leaving the Catalog with Chores saved goes up", async ({ page, baseURL }) => {
  await launchApp(page, baseURL!);
  await tab(page, "Afazeres").click();
  const add = page.getByRole("button", { name: "Adicionar afazer" });
  await add.click();
  await page.getByRole("button", { name: "Do Catálogo" }).click();
  await page.getByRole("button", { name: "Sugerir afazeres", exact: true }).click();
  await page.getByRole("button", { name: /^Adicionar \d+ afazer/ }).click();
  await page.getByRole("link", { name: /Ver lista$/ }).click();
  await expectPath(page, "/chores");
  await expect(add).toBeFocused();
  await page.goBack();
  await expectPath(page, "/");
});

test("skipping the Catalog goes up", async ({ page, baseURL }) => {
  await launchApp(page, baseURL!);
  await tab(page, "Afazeres").click();
  await page.getByRole("button", { name: "Adicionar afazer" }).click();
  await page.getByRole("button", { name: "Do Catálogo" }).click();
  await page.getByRole("link", { name: "Pular e adicionar afazeres depois" }).click();
  await expectPath(page, "/chores");
  await page.goBack();
  await expectPath(page, "/");
});

test("a Resident opened from Today: the back link goes to Home, and the device's Back to Today", async ({ page, baseURL }) => {
  await launchApp(page, baseURL!);
  await page.locator('a[href="/home/residents/resident-2"]').click();
  await expectPath(page, "/home/residents/resident-2");
  await up(page, "Seu lar").click();
  await expectPath(page, "/home");
  await page.goBack();
  await expectPath(page, "/");
});

test("a screen opened by its address has a working back link that leaves no way back into it", async ({ page }) => {
  await visit(page, "/ranking/nickname");
  await up(page, "Ranking").click();
  await expectPath(page, "/ranking");
  await page.goBack();
  expect(path(page)).not.toBe("/ranking/nickname");
});
