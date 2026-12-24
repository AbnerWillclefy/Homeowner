import type { Page } from "@playwright/test";
import { test, expect } from "../fixtures";
import { json } from "../mocks/api";
import { signedInHandlers } from "../mocks/handlers/signedIn";
import { tasksHandlers } from "../mocks/handlers/tasks";
import { RESIDENT_EMAIL, signedInResident } from "../mocks/sampleHome";
import { seedSession } from "../mocks/session";
import { launchApp } from "../pages/launch";

// What this covers, in pt-BR and en-US: the Task card on Today shows its Category (as text), Chore, Effort and a
// one-line why with only the buttons that make sense now (Recusar and Concluir on your own Task, Pegar on a pool
// Task). Tapping the card opens
// a Sheet with the whole story. Recusar and Concluir are shown at once and sent only when their toast closes
// (ADR 0029): Desfazer sends nothing, a tab change sends one, closing the toast sends one. Each of those would fail
// if the write were sent at tap time, because they read the fake API's request log before the toast closes.
// A Desfazer toast closes by itself after 3s (ADR 0029) and that sends the held write once; hovering it pauses the timer.
// Sample Home: you hold "Wash the dishes" and "Mop the floors" (both proposed); "Take out the trash" is in the pool.

const LOCALES = [
  {
    locale: "pt-BR",
    category: "Cozinha",
    effort: "Esforço: Leve",
    why: "Vence hoje.",
    refuse: (task: string) => `Recusar ${task}`,
    done: (task: string) => `Concluir ${task}`,
    take: (task: string) => `Pegar ${task}`,
    more: (task: string) => `Mais ações, ${task}`,
    doneItem: "Concluir",
    undo: "Desfazer",
    undoDone: (task: string) => `Desfazer conclusão de ${task}`,
    dismiss: "Dispensar mensagem",
    refused: "Tarefa recusada.",
    finished: "Tarefa concluída.",
    why_heading: "Por que hoje, para você",
    why_other: "Por que hoje",
    rows: ["Esforço", "Prazo", "Importância", "Exigências"],
    demands: "Abaixar-se",
    last: "Última vez",
    lastValue: "Ontem",
    sheetRefuse: "Recusar",
    sheetDone: "Concluir",
    close: "Fechar",
    lar: "Lar",
    hoje: "Hoje",
    stateProposed: "proposta para você",
  },
  {
    locale: "en-US",
    category: "Kitchen",
    effort: "Effort: Light",
    why: "It is due today.",
    refuse: (task: string) => `Refuse ${task}`,
    done: (task: string) => `Done with ${task}`,
    take: (task: string) => `Take ${task}`,
    more: (task: string) => `More actions, ${task}`,
    doneItem: "Done",
    undo: "Undo",
    undoDone: (task: string) => `Undo finishing ${task}`,
    dismiss: "Dismiss message",
    refused: "Task refused.",
    finished: "Task done.",
    why_heading: "Why today, for you",
    why_other: "Why today",
    rows: ["Effort", "Due", "Importance", "Demands"],
    demands: "Bending",
    last: "Last time",
    lastValue: "Yesterday",
    sheetRefuse: "Refuse",
    sheetDone: "Done",
    close: "Close",
    lar: "Home",
    hoje: "Today",
    stateProposed: "proposed for you",
  },
] as const;

const DISHES = "Wash the dishes";
const MOP = "Mop the floors";
const TRASH = "Take out the trash";

const posts = (requests: { method: string; path: string }[], action: string) =>
  requests.filter((r) => r.method === "POST" && r.path.endsWith(`/${action}`));

for (const l of LOCALES) {
  test.describe(l.locale, () => {
    test.use({ locale: l.locale, viewport: { width: 390, height: 844 }, fakeState: signedInResident() });

    test.beforeEach(async ({ page, fakeApi }) => {
      fakeApi.use(signedInHandlers);
      fakeApi.use(tasksHandlers);
      fakeApi.state.dayPlan!.mine[0]!.reason = "deadline_today";
      await seedSession(page, { email: RESIDENT_EMAIL });
    });

    const button = (page: Page, name: string) => page.getByRole("button", { name });
    const card = (page: Page, chore: string) => page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: chore }) });
    // Radix also writes the toast into a visually hidden live region, so only the one on screen counts.
    const toast = (page: Page, text: string) => page.getByText(text, { exact: true }).filter({ visible: true });

    test("a Proposed card shows its Category, Chore, Effort and why, its ⋯ menu, then Recusar and Concluir", async ({ page, baseURL }) => {
      await launchApp(page, baseURL!);
      const dishes = card(page, DISHES);
      await expect(dishes.getByText(l.category, { exact: true })).toBeVisible();
      await expect(dishes.getByText(l.effort, { exact: true })).toBeAttached();
      await expect(dishes.getByText(l.why, { exact: true })).toBeVisible();
      const buttons = dishes.getByRole("button");
      // Your own card draws the ⋯ menu beside its name, as the Main artboard does, then Recusar and Concluir.
      await expect(buttons).toHaveCount(4);
      await expect(buttons.nth(1)).toHaveAccessibleName(l.more(DISHES));
      await expect(buttons.nth(2)).toHaveAccessibleName(l.refuse(DISHES));
      await expect(buttons.nth(3)).toHaveAccessibleName(l.done(DISHES));
    });

    // A pool Task is a compact row: its open button is named by the Chore and then what the row says.
    const poolRow = (page: Page, chore: string) => page.getByRole("listitem").filter({ has: page.getByText(chore, { exact: true }) }).last();
    const openPool = (page: Page, chore: string) => poolRow(page, chore).getByRole("button", { name: new RegExp(`^${chore}\\.`) });

    test("a pool row has Pegar with Concluir in its Sheet's menu", async ({ page, baseURL }) => {
      await launchApp(page, baseURL!);
      const pool = poolRow(page, TRASH);
      await expect(pool.getByRole("button", { name: l.take(TRASH) })).toBeVisible();
      await expect(pool.getByRole("button", { name: l.done(TRASH) })).toHaveCount(0);
      await openPool(page, TRASH).click();
      await page.getByRole("dialog", { name: TRASH }).getByRole("button", { name: l.more(TRASH) }).click();
      // The Sheet's menu is a dropdown, as its artboard draws it, not a second Sheet.
      await expect(page.getByRole("menuitem", { name: l.doneItem, exact: true })).toBeVisible();
    });

    test("a pool Task's Sheet is headed without \"for you\"", async ({ page, baseURL }) => {
      await launchApp(page, baseURL!);
      await openPool(page, TRASH).click();
      const sheet = page.getByRole("dialog", { name: TRASH });
      await expect(sheet.getByText(l.why_other, { exact: true })).toBeVisible();
      await expect(sheet.getByText(l.why_heading, { exact: true })).toHaveCount(0);
    });

    test("tapping the card opens a Sheet with the why and the facts, and focus returns to the card", async ({ page, baseURL }) => {
      await launchApp(page, baseURL!);
      const opener = page.getByRole("button", { name: MOP, exact: true });
      await opener.click();
      const sheet = page.getByRole("dialog", { name: MOP });
      await expect(sheet).toBeVisible();
      await expect(sheet.getByText(l.why_heading, { exact: true })).toBeVisible();
      for (const row of l.rows) await expect(sheet.getByText(row, { exact: true })).toBeVisible();
      await expect(sheet.getByText(l.demands, { exact: true })).toBeVisible();
      // Nothing in the API says when it was last done, so the row is left out rather than guessed.
      await expect(sheet.getByText(l.last, { exact: true })).toHaveCount(0);
      await expect(sheet.getByRole("button", { name: l.more(MOP) })).toBeVisible();
      await expect(sheet).toHaveAccessibleDescription(new RegExp(` · ${l.stateProposed}$`));
      await page.keyboard.press("Escape");
      await expect(sheet).toHaveCount(0);
      await expect(opener).toBeFocused();
    });

    test("the Sheet says when it was last done, and has Recusar and Concluir at its foot", async ({ page, baseURL, fakeApi }) => {
      fakeApi.state.dayPlan!.mine[0]!.lastDone = { date: "2030-01-14", residentIds: [] };
      await launchApp(page, baseURL!);
      await page.getByRole("button", { name: DISHES, exact: true }).click();
      const sheet = page.getByRole("dialog", { name: DISHES });
      await expect(sheet.getByText(l.last, { exact: true })).toBeVisible();
      await expect(sheet.getByText(l.lastValue, { exact: true })).toBeVisible();
      const foot = sheet.locator("footer").getByRole("button");
      await expect(foot).toHaveText([l.sheetRefuse, l.sheetDone]);
    });

    test("Recusar in the Sheet closes it and offers Desfazer, sending nothing yet", async ({ page, baseURL, fakeApi }) => {
      await launchApp(page, baseURL!);
      await page.getByRole("button", { name: DISHES, exact: true }).click();
      await page.getByRole("dialog", { name: DISHES }).locator("footer").getByRole("button", { name: l.sheetRefuse, exact: true }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(toast(page, l.refused)).toBeVisible();
      expect(posts(fakeApi.requests, "refuse")).toHaveLength(0);
    });

    test("Recusar shows at once and Desfazer sends nothing", async ({ page, baseURL, fakeApi }) => {
      await launchApp(page, baseURL!);
      await button(page, l.refuse(DISHES)).click();
      await expect(button(page, l.done(DISHES))).toHaveCount(0);
      await expect(button(page, l.take(DISHES))).toBeVisible();
      await expect(toast(page, l.refused)).toBeVisible();
      expect(posts(fakeApi.requests, "refuse")).toHaveLength(0);
      await button(page, l.undo).click();
      await expect(button(page, l.done(DISHES))).toBeVisible();
      await expect(button(page, l.take(DISHES))).toHaveCount(0);
      // Give a wrongly sent write time to arrive.
      await page.waitForTimeout(300);
      expect(posts(fakeApi.requests, "refuse")).toHaveLength(0);
      // Past the 3s a closed Toast would have sent it.
      await page.waitForTimeout(4_000);
      expect(posts(fakeApi.requests, "refuse")).toHaveLength(0);
    });

    test("Concluir closes its toast by itself after 3 seconds and sends once", async ({ page, baseURL, fakeApi }) => {
      await launchApp(page, baseURL!);
      await button(page, l.done(DISHES)).click();
      await expect(toast(page, l.finished)).toBeVisible();
      await expect(toast(page, l.finished)).toHaveCount(0, { timeout: 4_000 });
      await expect.poll(() => posts(fakeApi.requests, "complete")).toHaveLength(1);
      await page.waitForTimeout(300);
      expect(posts(fakeApi.requests, "complete")).toHaveLength(1);
    });

    test("Recusar closes its toast by itself after 3 seconds and sends once", async ({ page, baseURL, fakeApi }) => {
      await launchApp(page, baseURL!);
      await button(page, l.refuse(DISHES)).click();
      await expect(toast(page, l.refused)).toBeVisible();
      await expect(toast(page, l.refused)).toHaveCount(0, { timeout: 4_000 });
      await expect.poll(() => posts(fakeApi.requests, "refuse")).toHaveLength(1);
      await page.waitForTimeout(300);
      expect(posts(fakeApi.requests, "refuse")).toHaveLength(1);
    });

    test("a hovered toast keeps its timer paused, and leaving it lets it run", async ({ page, baseURL, fakeApi }) => {
      await launchApp(page, baseURL!);
      await button(page, l.refuse(DISHES)).click();
      await toast(page, l.refused).hover();
      await page.waitForTimeout(4_000);
      await expect(toast(page, l.refused)).toBeVisible();
      expect(posts(fakeApi.requests, "refuse")).toHaveLength(0);
      await page.mouse.move(0, 0);
      await expect.poll(() => posts(fakeApi.requests, "refuse"), { timeout: 5_000 }).toHaveLength(1);
    });

    test("the card's Desfazer by keyboard leaves focus on the page's title, not the body", async ({ page, baseURL }) => {
      await launchApp(page, baseURL!);
      await button(page, l.done(DISHES)).focus();
      await page.keyboard.press("Enter");
      await button(page, l.undoDone(DISHES)).focus();
      await page.keyboard.press("Enter");
      await expect(button(page, l.done(DISHES))).toBeVisible();
      await expect(page.locator("#today-heading")).toBeFocused();
    });

    test("a reload with the Concluir toast up ends with the Task done, though the first read had it open", async ({ page, baseURL, fakeApi }) => {
      // The write is still on its way when the new page reads: the answer is lost and the plan unchanged.
      fakeApi.override("POST /home/tasks/{id}/complete", () => json(500, { error: "internal" }));
      await launchApp(page, baseURL!);
      await button(page, l.done(DISHES)).click();
      await page.reload();
      await expect(button(page, l.done(DISHES))).toBeVisible();
      // Now the server has it.
      const plan = fakeApi.state.dayPlan!;
      const done = plan.mine.shift()!;
      plan.doneToday.push({ id: done.id, choreName: done.choreName, completedAt: "2030-01-15T12:00:00Z", with: [] });
      await expect(button(page, l.done(DISHES))).toHaveCount(0, { timeout: 8_000 });
      await expect(card(page, DISHES)).toBeVisible();
    });

    test("Recusar then switching tab sends one request", async ({ page, baseURL, fakeApi }) => {
      await launchApp(page, baseURL!);
      await button(page, l.refuse(DISHES)).click();
      await expect(toast(page, l.refused)).toBeVisible();
      expect(posts(fakeApi.requests, "refuse")).toHaveLength(0);
      await page.getByRole("navigation").getByRole("link", { name: l.lar, exact: true }).click();
      await expect.poll(() => posts(fakeApi.requests, "refuse").length).toBe(1);
      await page.getByRole("navigation").getByRole("link", { name: l.hoje, exact: true }).click();
      await expect(button(page, l.take(DISHES))).toBeVisible();
      expect(posts(fakeApi.requests, "refuse")).toHaveLength(1);
    });

    test("Concluir then closing the toast sends one request, and a second Concluir sends the first", async ({ page, baseURL, fakeApi }) => {
      await launchApp(page, baseURL!);
      await button(page, l.done(DISHES)).click();
      await expect(button(page, l.done(DISHES))).toHaveCount(0);
      await expect(toast(page, l.finished)).toBeVisible();
      expect(posts(fakeApi.requests, "complete")).toHaveLength(0);
      // The other card stays usable while one write is held; pressing it sends the first.
      await button(page, l.done(MOP)).click();
      await expect.poll(() => posts(fakeApi.requests, "complete").map((r) => r.path)).toEqual(["/home/tasks/task-1/complete"]);
      await page.getByRole("button", { name: l.dismiss }).click();
      await expect.poll(() => posts(fakeApi.requests, "complete")).toHaveLength(2);
    });

    test("closing the Concluir toast sends it once", async ({ page, baseURL, fakeApi }) => {
      await launchApp(page, baseURL!);
      await button(page, l.done(DISHES)).click();
      await expect(toast(page, l.finished)).toBeVisible();
      expect(posts(fakeApi.requests, "complete")).toHaveLength(0);
      await page.getByRole("button", { name: l.dismiss }).click();
      await expect.poll(() => posts(fakeApi.requests, "complete")).toHaveLength(1);
      await page.waitForTimeout(300);
      expect(posts(fakeApi.requests, "complete")).toHaveLength(1);
    });
  });
}
