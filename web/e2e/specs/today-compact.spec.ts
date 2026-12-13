import type { Page } from "@playwright/test";
import { test, expect } from "../fixtures";
import { signedInHandlers } from "../mocks/handlers/signedIn";
import { tasksHandlers } from "../mocks/handlers/tasks";
import { uncheckedDay } from "../mocks/handlers/today";
import { RESIDENT_EMAIL, signedInResident } from "../mocks/sampleHome";
import { seedSession } from "../mocks/session";
import { launchApp } from "../pages/launch";

// What this covers, in pt-BR: Today's compact lists as the Hoje artboards draw them. "Aceitar todas" sits in the "Suas tarefas"
// heading row; "Dos outros" is one list whose done rows open the other Resident's page and whose open rows open the Task's Sheet; "Ainda por fazer" has Pegar on each row, and
// taking a Task moves it into yours; Desfazer is on the "Concluídas hoje" row while the Completion is held, and dropping it
// restores the Task with nothing sent; when everything of yours is done the screen says so; before the Check-in the title
// greets the Resident; and offline a banner names the plan shown and every action waits until the connection is back.

const l = {
  mine: "Suas tarefas",
  acceptAll: "Aceitar todas",
  others: "Dos outros",
  pool: "Ainda por fazer",
  take: "Pegar Take out the trash",
  accept: (task: string) => `Aceitar ${task}`,
  undo: "Desfazer conclusão de Wash the dishes",
  done: "Concluir Wash the dishes",
  doneHeading: "Concluídas hoje",
  allDone: "Tudo feito por hoje",
  banner: /^Sem conexão\. Mostrando o plano de \d{1,2}:\d{2}\.$/,
  actionsNote: "Sem conexão, as ações voltam quando a internet voltar.",
  greeting: /^(Bom dia|Boa tarde|Boa noite), Abner$/,
};

test.describe("pt-BR", () => {
  test.use({ locale: "pt-BR", viewport: { width: 390, height: 844 }, fakeState: signedInResident() });

  test.beforeEach(async ({ page, fakeApi }) => {
    fakeApi.use(signedInHandlers);
    fakeApi.use(tasksHandlers);
    fakeApi.state.user.displayName = "Abner";
    await seedSession(page, { email: RESIDENT_EMAIL });
  });

  // The Check-in dialog opens by itself on an unchecked day and hides the page behind it.
  const dismissCheckIn = async (page: Page) => {
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  };
  const heading = (page: Page, name: string) => page.getByRole("heading", { level: 2, name });
  // The block a heading names: its row's parent.
  const block = (page: Page, name: string) => heading(page, name).locator("xpath=ancestor::*[@data-slot='section-heading']/parent::*");

  test("Aceitar todas is a small action in the Suas tarefas heading row, and still says how many for assistive tech", async ({ page, baseURL }) => {
    await launchApp(page, baseURL!);
    const row = heading(page, l.mine).locator("xpath=ancestor::*[@data-slot='section-heading']");
    const accept = row.getByRole("button", { name: l.acceptAll });
    await expect(accept).toBeVisible();
    await expect(accept).toHaveAccessibleName("Aceitar todas as 2 tarefas");
    await expect(accept).toHaveText(l.acceptAll);
  });

  test("Dos outros is one list, a row per Task: a done one opens the Resident's page, an open one its Sheet", async ({ page, baseURL, fakeApi }) => {
    const plan = fakeApi.state.dayPlan!;
    plan.others = [
      {
        residentId: "resident-2",
        tasks: plan.others[0]!.tasks,
        done: [{ id: "task-done", choreName: "Vacuum the living room", completedAt: "2030-01-15T11:40:00Z", category: "floors", with: [] }],
      },
    ];
    await launchApp(page, baseURL!);
    const others = block(page, l.others);
    await expect(others.getByText("Bruna Souza · 1 de 2 feitas", { exact: true })).toBeVisible();
    const rows = others.getByRole("listitem");
    await expect(rows).toHaveCount(2);
    // Done first, with its time in the Home's zone; then the open one.
    await expect(rows.first()).toContainText("Vacuum the living room");
    await expect(rows.first()).toContainText("concluída 8:40");
    await expect(rows.last()).toContainText("Take out the trash");
    await expect(rows.getByRole("link")).toHaveCount(1);
    await expect(rows.first().getByRole("link")).toHaveAttribute("href", "/home/residents/resident-2");
    await expect(rows.last().getByRole("button")).toBeVisible();
    await rows.first().getByRole("link").click();
    await expect(page).toHaveURL(/\/home\/residents\/resident-2$/);
  });

  test("Pegar on a pool row takes the Task, which moves into Suas tarefas", async ({ page, baseURL, fakeApi }) => {
    await launchApp(page, baseURL!);
    const pool = block(page, l.pool);
    await expect(pool.getByRole("listitem")).toHaveCount(1);
    await pool.getByRole("button", { name: l.take }).click();
    await expect(pool.getByRole("listitem")).toHaveCount(0);
    expect(fakeApi.requests.filter((r) => r.method === "POST" && r.path.endsWith("/take"))).toHaveLength(1);
    await expect(block(page, l.mine).getByRole("heading", { level: 3, name: "Take out the trash" })).toBeVisible();
  });

  test("a pool row opens its Sheet from anywhere on the row, not from Pegar", async ({ page, baseURL }) => {
    await launchApp(page, baseURL!);
    const row = block(page, l.pool).getByRole("listitem");
    await row.scrollIntoViewIfNeeded();
    const box = (await row.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.getByRole("dialog", { name: "Take out the trash" })).toBeVisible();
  });

  test("Desfazer is on the Concluídas hoje row while the Completion is held, and drops it with nothing sent", async ({ page, baseURL, fakeApi }) => {
    fakeApi.state.dayPlan!.mine[0]!.committed = true;
    await launchApp(page, baseURL!);
    await page.getByRole("button", { name: l.done }).click();
    const done = block(page, l.doneHeading);
    await expect(done.getByRole("heading", { level: 3, name: "Wash the dishes" })).toBeVisible();
    await done.getByRole("button", { name: l.undo }).click();
    await expect(heading(page, l.doneHeading)).toHaveCount(0);
    await expect(page.getByRole("button", { name: l.done })).toBeVisible();
    expect(fakeApi.requests.filter((r) => r.path.endsWith("/complete"))).toHaveLength(0);
  });

  test("when everything of yours is done, Tudo feito por hoje replaces Suas tarefas and the Completions are rows", async ({ page, baseURL, fakeApi }) => {
    const plan = fakeApi.state.dayPlan!;
    plan.doneToday = [{ id: "task-1", choreName: "Wash the dishes", completedAt: "2030-01-15T12:02:00Z", category: "kitchen", with: [] }];
    plan.mine = [];
    await launchApp(page, baseURL!);
    await expect(page.getByText(l.allDone, { exact: true })).toBeVisible();
    await expect(heading(page, l.mine)).toHaveCount(0);
    await expect(page.getByText("Nada para você hoje")).toHaveCount(0);
    await expect(block(page, l.doneHeading).getByRole("listitem").filter({ hasText: "Wash the dishes" })).toBeVisible();
  });

  test("a day with nothing assigned keeps Nada para você hoje", async ({ page, baseURL, fakeApi }) => {
    fakeApi.state.dayPlan!.mine = [];
    await launchApp(page, baseURL!);
    await expect(page.getByText("Nada para você hoje. Aproveite o dia.")).toBeVisible();
    await expect(page.getByText(l.allDone, { exact: true })).toHaveCount(0);
  });

  test("before the Check-in the title greets the Resident, and Hoje comes back after it", async ({ page, baseURL, fakeApi }) => {
    fakeApi.state.checkIn = uncheckedDay();
    await launchApp(page, baseURL!);
    await dismissCheckIn(page);
    await expect(page.getByRole("heading", { level: 1, name: l.greeting })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: "Hoje", exact: true })).toHaveCount(0);
  });

  test("Enquanto isso lists the Residents who checked in, and nothing when nobody did", async ({ page, baseURL, fakeApi }) => {
    fakeApi.state.checkIn = uncheckedDay();
    fakeApi.state.residents![1]!.checkedInToday = true;
    await launchApp(page, baseURL!);
    await dismissCheckIn(page);
    const meanwhile = page.getByRole("listitem").filter({ hasText: "Bruna Souza já fez o check-in" });
    await expect(meanwhile).toContainText("1 tarefa para hoje");
    await expect(meanwhile.getByRole("link")).toHaveAttribute("href", "/home/residents/resident-2");
  });

  test("Enquanto isso is not there when nobody else checked in", async ({ page, baseURL, fakeApi }) => {
    fakeApi.state.checkIn = uncheckedDay();
    await launchApp(page, baseURL!);
    await dismissCheckIn(page);
    await expect(page.getByRole("heading", { level: 1, name: l.greeting })).toBeVisible();
    await expect(page.getByText("Enquanto isso")).toHaveCount(0);
  });

  test("offline: the banner names the plan shown, every action waits, and they come back online", async ({ page, baseURL, context }) => {
    await launchApp(page, baseURL!);
    const accept = page.getByRole("button", { name: l.accept("Wash the dishes") });
    await expect(accept).toBeEnabled();
    await expect(page.getByText(l.banner)).toHaveCount(0);

    await context.setOffline(true);
    await expect(page.getByText(l.banner)).toBeVisible();
    await expect(accept).toBeDisabled();
    await expect(page.getByRole("button", { name: "Aceitar todas as 2 tarefas" })).toBeDisabled();
    await expect(page.getByRole("button", { name: l.take })).toBeDisabled();
    // Said once, on the first card with buttons.
    await expect(page.getByText(l.actionsNote)).toHaveCount(1);
    await expect(page.getByRole("button", { name: /^Energia: /, disabled: true })).toBeVisible();

    await context.setOffline(false);
    await expect(page.getByText(l.banner)).toHaveCount(0);
    await expect(accept).toBeEnabled();
    await expect(page.getByRole("button", { name: l.take })).toBeEnabled();
    await expect(page.getByText(l.actionsNote)).toHaveCount(0);
  });
});
