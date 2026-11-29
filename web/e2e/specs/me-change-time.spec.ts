import type { Locator, Page } from "@playwright/test";
import { test, expect } from "../fixtures";
import { json } from "../mocks/api";
import { signedInHandlers } from "../mocks/handlers/signedIn";
import { hold } from "../mocks/hold";
import { RESIDENT_EMAIL, signedInResident, thirtyDayHistory } from "../mocks/sampleHome";
import { seedSession } from "../mocks/session";
import { launchApp, visit } from "../pages/launch";

// What this covers, in pt-BR and at the largest text size: the "Change time" action on Minhas conclusões (the clock
// icon at the end of each row, reached from Me's History row) and on Today's Done cards, which opens a Sheet. Saving closes it and sends at once, with Desfazer in a toast that
// writes the old time back (and, refused, says why in an error toast); a Completion moves from today to
// yesterday and Today's Done list loses it; the server's day wins when the device zone differs from the Home's;
// every error code shows its calm message in a toast and leaves the Completion where it was; a value outside the
// bounds is refused in the Sheet without a call; a double click sends one PATCH; keyboard only, with focus back
// on the action; and no action on a housemate's page.
// The app's clock is fixed at 10:30 on 2030-01-15 in the Home's zone (America/Sao_Paulo, which is also the device).

const LOCALES = [
  {
    locale: "pt-BR",
    me: "Eu",
    completions: "Minhas conclusões",
    home: "Lar",
    change: "Mudar horário",
    label: "Concluída às",
    title: "Mudar horário",
    save: "Salvar",
    undo: "Desfazer",
    changed: `Hora de ${"Deep clean the shower"} alterada.`,
    today: "Hoje",
    yesterday: "Ontem",
    errors: {
      in_future: "Esse horário ainda não chegou. Escolha um que já passou.",
      too_old: "Só dá para mudar os últimos 30 dias. Escolha um dia mais recente.",
      before_task: "Isso é antes de a tarefa começar. Escolha um horário mais tarde.",
      invalid_completed_at: "Esse horário está incompleto. Escolha a data e a hora.",
      not_yours: "Só quem fez esta tarefa pode mudar a hora dela.",
      notFound: "Esta conclusão não está mais aqui. Abra a tela de novo para ver a lista atual.",
      offline: "Sem conexão agora. Confira e tente de novo.",
      error: "Não foi possível salvar a hora. Tente de novo em instantes.",
    },
  },
] as const;

const SHOWER = "Deep clean the shower";
const STOVE = "Clean the stove";

/** The caller's history, the shower also in Today's Done list, and the stove only able to move back to 2030-01-14. */
const withToday = () => {
  const state = signedInResident();
  const history = thirtyDayHistory();
  history.find((completion) => completion.id === "h3")!.windowStart = "2030-01-14";
  state.residents![0]!.completions = history;
  state.residents![1]!.completions = [{ id: "b1", choreName: "Water the plants", category: "outdoor", completedAt: "2030-01-15T12:30:00Z" }];
  state.dayPlan!.doneToday = [
    { id: "task-h1", completionId: "h1", choreName: SHOWER, completedAt: "2030-01-15T12:02:00Z", category: "bathroom", with: [] },
  ];
  return state;
};

const nav = (page: Page, name: string) => page.getByRole("navigation").getByRole("link", { name, exact: true });
const patches = (requests: { method: string; path: string; body: unknown }[]) => requests.filter((r) => r.method === "PATCH");
// The largest text size: the root font size doubled, so every rem grows with it.
const largestText = (page: Page) => page.addInitScript(() => void document.addEventListener("DOMContentLoaded", () => (document.documentElement.style.fontSize = "200%")));
const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
const dayList = (page: Page, heading: string): Locator =>
  page.getByRole("heading", { name: heading, level: 2 }).locator("xpath=ancestor::*[@data-slot='section-heading']/following-sibling::ul");

for (const l of LOCALES) {
  test.describe(l.locale, () => {
    test.use({ locale: l.locale, viewport: { width: 390, height: 844 }, fakeState: withToday() });

    test.beforeEach(async ({ page, fakeApi }) => {
      fakeApi.use(signedInHandlers);
      await seedSession(page, { email: RESIDENT_EMAIL });
      await largestText(page);
      await page.clock.setFixedTime(new Date("2030-01-15T10:30:00-03:00"));
    });

    async function openMe(page: Page, baseURL: string | undefined) {
      await launchApp(page, baseURL!);
      await openCompletions(page);
    }
    async function openCompletions(page: Page) {
      await nav(page, l.me).click();
      await page.getByRole("link", { name: new RegExp(`^${l.completions}`) }).click();
      await expect(page.getByRole("heading", { name: l.completions, level: 1 })).toBeVisible();
    }
    const card = (page: Page, chore: string) => page.getByRole("listitem").filter({ hasText: chore });
    const changeOf = (page: Page, chore: string) => card(page, chore).getByRole("button", { name: new RegExp(`^${l.change}.*: ${chore}$|^${l.change}$`) });
    const dialogOf = (page: Page) => page.getByRole("dialog", { name: l.title });

    const undo = (page: Page) => page.getByRole("button", { name: l.undo });
    // Radix also writes the toast into a visually hidden live region, so only the one on screen counts.
    const toast = (page: Page, text: string) => page.getByText(text, { exact: true }).filter({ visible: true });

    test("moves a Completion from today to yesterday at once with Desfazer, and Today's Done list loses it", async ({ page, baseURL, fakeApi }) => {
      await openMe(page, baseURL);
      await expect(dayList(page, l.today).getByRole("listitem")).toHaveCount(2);
      await changeOf(page, SHOWER).click();
      const dialog = dialogOf(page);
      await expect(dialog.getByLabel(l.label)).toHaveValue("2030-01-15T09:02");
      expect(await noOverflow(page)).toBe(true);
      await dialog.getByLabel(l.label).fill("2030-01-14T18:00");
      await dialog.getByRole("button", { name: l.save }).click();

      // Sent at once, not when a toast closes: the Sheet is gone and the toast offers Desfazer.
      await expect(dialog).toHaveCount(0);
      await expect(toast(page, l.changed)).toBeVisible();
      await expect(undo(page)).toBeVisible();
      await expect(dayList(page, l.today).getByRole("listitem")).toHaveCount(1);
      await expect(dayList(page, l.yesterday).getByRole("listitem").filter({ hasText: SHOWER })).toHaveCount(1);
      expect(patches(fakeApi.requests).map((r) => r.body)).toEqual([{ completedAt: "2030-01-14T21:00:00.000Z" }]);

      // Desfazer writes the old time back.
      await undo(page).click();
      await expect(dayList(page, l.today).getByRole("listitem")).toHaveCount(2);
      await expect(dayList(page, l.yesterday).getByRole("listitem").filter({ hasText: SHOWER })).toHaveCount(0);
      expect(patches(fakeApi.requests).map((r) => r.body)).toEqual([
        { completedAt: "2030-01-14T21:00:00.000Z" },
        { completedAt: "2030-01-15T12:02:00Z" },
      ]);
    });

    test("moves a Completion and leaves Today's Done list without it", async ({ page, baseURL }) => {
      await openMe(page, baseURL);
      await changeOf(page, SHOWER).click();
      await dialogOf(page).getByLabel(l.label).fill("2030-01-14T18:00");
      await dialogOf(page).getByRole("button", { name: l.save }).click();
      await expect(toast(page, l.changed)).toBeVisible();
      await nav(page, l.home).click();
      await expect(page.getByText("Vacuum the living room")).toHaveCount(0);
      await expect(page.getByText(SHOWER, { exact: true })).toHaveCount(0);
    });

    test("moves a Completion from Today's Done card, and Me shows it under its new day", async ({ page, baseURL }) => {
      await launchApp(page, baseURL!);
      const done = card(page, SHOWER);
      await expect(done).toBeVisible();
      // At the end of the card's one head row, beside the name rather than on a row of its own.
      const [name, button] = await Promise.all([done.getByText(SHOWER, { exact: true }).boundingBox(), changeOf(page, SHOWER).boundingBox()]);
      expect(button!.x).toBeGreaterThan(name!.x + name!.width - 1);
      expect(button!.y).toBeLessThan(name!.y + name!.height);

      await changeOf(page, SHOWER).click();
      await dialogOf(page).getByLabel(l.label).fill("2030-01-14T18:00");
      await dialogOf(page).getByRole("button", { name: l.save }).click();
      await expect(dialogOf(page)).toHaveCount(0);
      await expect(page.getByText(SHOWER, { exact: true })).toHaveCount(0);

      await openCompletions(page);
      await expect(dayList(page, l.yesterday).getByRole("listitem").filter({ hasText: SHOWER })).toHaveCount(1);
    });

    test.describe("with a device in another zone than the Home", () => {
      // Tokyo is 12 hours ahead of Sao Paulo: 10:00 on the 15th there is 22:00 on the 14th in the Home.
      test.use({ timezoneId: "Asia/Tokyo" });

      test("counts the day the server decided", async ({ page, baseURL, fakeApi }) => {
        await openMe(page, baseURL);
        await changeOf(page, SHOWER).click();
        await dialogOf(page).getByLabel(l.label).fill("2030-01-15T10:00");
        await dialogOf(page).getByRole("button", { name: l.save }).click();
        await expect(dialogOf(page)).toHaveCount(0);
        await expect(dayList(page, l.yesterday).getByRole("listitem").filter({ hasText: SHOWER })).toHaveCount(1);
        expect(patches(fakeApi.requests).map((r) => r.body)).toEqual([{ completedAt: "2030-01-15T01:00:00.000Z" }]);
        await expect(dayList(page, l.today).getByRole("listitem").filter({ hasText: SHOWER })).toHaveCount(0);
      });
    });

    test("refuses a time outside the window in the Sheet without calling the API", async ({ page, baseURL, fakeApi }) => {
      await openMe(page, baseURL);
      await changeOf(page, SHOWER).click();
      const dialog = dialogOf(page);
      await dialog.getByLabel(l.label).fill("2030-01-15T10:31");
      await dialog.getByRole("button", { name: l.save }).click();
      await expect(dialog.getByRole("alert")).toHaveText(l.errors.in_future);
      await dialog.getByLabel(l.label).fill("2029-12-16T23:59");
      await dialog.getByRole("button", { name: l.save }).click();
      await expect(dialog.getByRole("alert")).toHaveText(l.errors.too_old);
      expect(patches(fakeApi.requests)).toHaveLength(0);

      // Exactly now is allowed.
      await dialog.getByLabel(l.label).fill("2030-01-15T10:30");
      await dialog.getByRole("button", { name: l.save }).click();
      await expect(dialog).toHaveCount(0);
      expect(patches(fakeApi.requests)).toHaveLength(1);
    });

    for (const [name, status, body, message] of [
      ["in_future", 400, { error: "in_future" }, l.errors.in_future],
      ["too_old", 400, { error: "too_old" }, l.errors.too_old],
      ["before_task", 400, { error: "before_task" }, l.errors.before_task],
      ["invalid_completed_at", 400, { error: "invalid_completed_at" }, l.errors.invalid_completed_at],
      ["not_yours", 409, { error: "not_yours" }, l.errors.not_yours],
      ["completion not found", 404, { error: "completion not found" }, l.errors.notFound],
      ["a server failure", 500, { error: "internal error" }, l.errors.error],
    ] as const) {
      test(`says ${name} calmly in a toast, with no Desfazer, and leaves the Completion where it was`, async ({ page, baseURL, fakeApi }) => {
        fakeApi.override("PATCH /home/completions/{id}", json(status, body), { once: true });
        await openMe(page, baseURL);
        await changeOf(page, SHOWER).click();
        await dialogOf(page).getByRole("button", { name: l.save }).click();

        await expect(toast(page, message)).toBeVisible();
        expect(message).not.toContain("!");
        await expect(undo(page)).toHaveCount(0);
        await expect(dialogOf(page)).toHaveCount(0);
        expect(await noOverflow(page)).toBe(true);
        await expect(dayList(page, l.today).getByRole("listitem")).toHaveCount(2);

        // The same action sends again, and this time the fake answers.
        await changeOf(page, SHOWER).click();
        await dialogOf(page).getByRole("button", { name: l.save }).click();
        await expect(toast(page, l.changed)).toBeVisible();
        expect(patches(fakeApi.requests)).toHaveLength(2);
      });
    }

    test("a Desfazer the server refuses (outside the 30 days) says why in the usual error toast", async ({ page, baseURL, fakeApi }) => {
      await openMe(page, baseURL);
      await changeOf(page, SHOWER).click();
      await dialogOf(page).getByLabel(l.label).fill("2030-01-14T18:00");
      await dialogOf(page).getByRole("button", { name: l.save }).click();
      await expect(undo(page)).toBeVisible();
      fakeApi.override("PATCH /home/completions/{id}", json(400, { error: "too_old" }), { once: true });
      await undo(page).click();
      await expect(toast(page, l.errors.too_old)).toBeVisible();
      // Nothing was written back: the Completion is still where the move put it.
      await expect(dayList(page, l.yesterday).getByRole("listitem").filter({ hasText: SHOWER })).toHaveCount(1);
    });

    test("says a network failure calmly in a toast", async ({ page, baseURL }) => {
      await page.route(/\/home\/completions\//, (route) => route.abort("failed"));
      await openMe(page, baseURL);
      await changeOf(page, SHOWER).click();
      await dialogOf(page).getByRole("button", { name: l.save }).click();
      await expect(toast(page, l.errors.offline)).toBeVisible();
      await expect(undo(page)).toHaveCount(0);
    });

    test("the server's before_task rule answers a move to before the Task started", async ({ page, baseURL }) => {
      await openMe(page, baseURL);
      await changeOf(page, STOVE).click();
      await dialogOf(page).getByLabel(l.label).fill("2030-01-13T10:00");
      await dialogOf(page).getByRole("button", { name: l.save }).click();
      await expect(toast(page, l.errors.before_task)).toBeVisible();
    });

    test("a double click on Save sends one PATCH", async ({ page, baseURL, fakeApi }) => {
      const held = hold(page, /\/home\/completions\//);
      await openMe(page, baseURL);
      await changeOf(page, SHOWER).click();
      const dialog = dialogOf(page);
      await dialog.getByLabel(l.label).fill("2030-01-14T18:00");
      await dialog.getByRole("button", { name: l.save }).dblclick();
      await expect(dialog).toHaveCount(0);
      held.release();
      await expect(toast(page, l.changed)).toBeVisible();
      expect(patches(fakeApi.requests)).toHaveLength(1);
    });

    test("works with the keyboard alone, and focus returns to the action", async ({ page, baseURL }) => {
      await openMe(page, baseURL);
      const action = changeOf(page, SHOWER);
      await action.focus();
      await page.keyboard.press("Enter");
      const dialog = dialogOf(page);
      await expect(dialog).toBeVisible();
      await dialog.getByLabel(l.label).focus();
      await dialog.getByLabel(l.label).fill("2030-01-15T09:30");
      await page.keyboard.press("Enter");
      await expect(dialog).toHaveCount(0);
      await expect(changeOf(page, SHOWER)).toBeFocused();

      // Escape closes without saving and also returns focus.
      await page.keyboard.press("Enter");
      await expect(dialog).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await expect(changeOf(page, SHOWER)).toBeFocused();
    });

    test("has no action on a housemate's page", async ({ page }) => {
      await visit(page, "/home/residents/resident-2");
      await expect(page.getByText("Water the plants")).toBeVisible();
      await expect(page.getByRole("button", { name: l.change })).toHaveCount(0);
    });
  });
}
