import type { Page } from "@playwright/test";
import { test, expect } from "../fixtures";
import { json, type FakeState } from "../mocks/api";
import { signedInHandlers } from "../mocks/handlers/signedIn";
import { FAKE_NOW } from "../mocks/handlers/today";
import { RESIDENT_EMAIL, signedInResident } from "../mocks/sampleHome";
import { seedSession } from "../mocks/session";
import { launchApp } from "../pages/launch";

// What this covers, in pt-BR first and en-US: another Resident's open Task in "Dos outros" opens its Sheet, whose ⋯ menu
// holds "Registrar conclusão" above "Editar o afazer" and whose footer stays empty. It opens "Quem fez?" in the same
// Sheet: every Resident of the Home as a checkbox row, the holder checked and captioned, Salvar disabled with its reason
// until as many as the Chore takes are checked. Salvar sends POST /home/chores/{id}/completions for today in the Home's
// zone (not the device's), at once and with no Desfazer, and the Day Plan updates without a reload: the Task is a done
// row, and the caller's own done list has it when they were named. An already recorded Task, a Drained caller and
// being offline are covered too. Sample Home: Bruna Souza (resident-2) holds "Take out the trash"; you are resident-1.

const LOCALES = [
  {
    locale: "pt-BR",
    menu: "Mais ações, Take out the trash",
    record: "Registrar conclusão",
    edit: "Editar o afazer",
    who: "Quem fez?",
    held: "Estava com a tarefa",
    more: "Marque mais 1 para salvar",
    picked: (n: number) => (n === 1 ? "1 marcada" : `${n} marcadas`),
    save: "Salvar",
    back: "Voltar",
    recorded: "Registrado para Abner e Bruna Souza. Para corrigir, abra o Histórico.",
    recordedYou: "Registrado para Abner. Para corrigir, abra o Histórico.",
    already: "Esta conclusão já foi registrada. Veja no Histórico.",
    doneRow: /concluída/,
    doneHeading: "Concluídas hoje",
  },
  {
    locale: "en-US",
    menu: "More actions, Take out the trash",
    record: "Mark as done",
    edit: "Edit the Chore",
    who: "Who did it?",
    held: "Had it",
    more: "Pick 1 more to save",
    picked: (n: number) => `${n} picked`,
    save: "Save",
    back: "Back",
    recorded: "Recorded for Abner and Bruna Souza. To correct it, open History.",
    recordedYou: "Recorded for Abner. To correct it, open History.",
    already: "This was already recorded. See it in History.",
    doneRow: /done/,
    doneHeading: "Done today",
  },
] as const;

const TRASH = "Take out the trash";

/** Abner (you), Bruna (holds the trash) and Caio, so the picker has three rows. */
function housemates(): FakeState {
  const state = signedInResident();
  state.user.displayName = "Abner";
  state.residents = [
    { id: "resident-1", you: true, name: "Abner", photoUrl: null },
    { id: "resident-2", you: false, name: "Bruna Souza", photoUrl: null },
    { id: "resident-3", you: false, name: "Caio Lima", photoUrl: null },
  ];
  return state;
}

// The open row is a button; once recorded it is a link to its Resident.
const openRow = (page: Page) => page.getByRole("listitem").filter({ hasText: TRASH }).getByRole("button").first();
const records = (requests: { method: string; path: string; body: unknown }[]) => requests.filter((r) => r.method === "POST" && r.path.endsWith("/completions"));

for (const l of LOCALES) {
  test.describe(l.locale, () => {
    test.use({ locale: l.locale, viewport: { width: 390, height: 844 }, fakeState: housemates() });

    test.beforeEach(async ({ page, fakeApi }) => {
      fakeApi.use(signedInHandlers);
      await seedSession(page, { email: RESIDENT_EMAIL });
      await page.clock.setFixedTime(new Date(FAKE_NOW));
    });

    const sheet = (page: Page, name: string) => page.getByRole("dialog", { name });
    const box = (page: Page, name: string) => sheet(page, l.who).getByRole("checkbox", { name: new RegExp(`^${name}`) });

    async function openPicker(page: Page, baseURL: string | undefined) {
      await launchApp(page, baseURL!);
      await openRow(page).click();
      await expect(sheet(page, TRASH)).toBeVisible();
      await page.getByRole("button", { name: l.menu }).click();
      await page.getByRole("menuitem", { name: l.record, exact: true }).click();
      await expect(sheet(page, l.who)).toBeVisible();
    }

    test("another Resident's Task opens a Sheet with no footer button, and the menu has the action above Edit", async ({ page, baseURL }) => {
      await launchApp(page, baseURL!);
      await openRow(page).click();
      const task = sheet(page, TRASH);
      await expect(task).toBeVisible();
      await expect(task.locator("footer")).toHaveCount(0);
      await page.getByRole("button", { name: l.menu }).click();
      await expect(page.getByRole("menuitem")).toHaveText([l.record, l.edit]);
    });

    test("records for the holder and you, for today in the Home's zone, and the Day Plan updates without a reload", async ({ page, baseURL, fakeApi }) => {
      await launchApp(page, baseURL!);
      await openRow(page).click();
      await page.getByRole("button", { name: l.menu }).click();
      await page.getByRole("menuitem", { name: l.record, exact: true }).click();

      // Everyone in the Home, the holder checked and captioned, and Salvar ready for one.
      const checkboxes = sheet(page, l.who).getByRole("checkbox");
      await expect(checkboxes).toHaveCount(3);
      await expect(box(page, "Bruna Souza")).toBeChecked();
      await expect(box(page, "Bruna Souza")).toContainText(l.held);
      await expect(box(page, "Abner")).not.toBeChecked();
      await expect(sheet(page, l.who).getByText(l.picked(1), { exact: true })).toBeVisible();

      // Unchecking the holder leaves nobody: Salvar waits, and says why in text.
      await box(page, "Bruna Souza").click();
      await expect(sheet(page, l.who).getByRole("button", { name: l.save, exact: true })).toBeDisabled();
      await expect(sheet(page, l.who).getByText(l.more, { exact: true })).toBeVisible();
      await box(page, "Bruna Souza").click();
      await box(page, "Abner").click();
      await sheet(page, l.who).getByRole("button", { name: l.save, exact: true }).click();

      await expect(sheet(page, TRASH).getByText(l.recorded, { exact: true })).toBeVisible();
      const [sent, ...rest] = records(fakeApi.requests);
      expect(rest).toHaveLength(0);
      expect(sent!.path).toBe("/home/chores/chore-3/completions");
      expect(sent!.body).toEqual({ on: "2030-01-15", residentIds: ["resident-2", "resident-1"] });
      // No Desfazer: the picker was the confirmation.
      await expect(page.getByRole("button", { name: /Desfazer|Undo/ })).toHaveCount(0);

      // The same page, no reload: Dos outros shows the Task done, and it is among your done Tasks.
      await page.keyboard.press("Escape");
      await expect(sheet(page, TRASH)).toHaveCount(0);
      await expect(page.getByRole("listitem").filter({ hasText: TRASH }).filter({ hasText: l.doneRow }).first()).toBeVisible();
      await expect(page.getByRole("heading", { name: l.doneHeading })).toBeVisible();
      // The plan was read again after the write (the launch read came with /boot), and the page was never reloaded.
      const afterWrite = fakeApi.requests.slice(fakeApi.requests.findIndex((r) => r.method === "POST" && r.path.endsWith("/completions")));
      expect(afterWrite.some((r) => r.method === "GET" && r.path === "/home/day-plan")).toBe(true);
      // Focus is back on the row that is now its done row.
      await expect(page.getByRole("listitem").filter({ hasText: TRASH }).filter({ hasText: l.doneRow }).first().getByRole("link")).toBeFocused();
    });

    test("recorded only for you, with no row left in Dos outros: the Sheet says so, and closing it focuses the page's title", async ({ page, baseURL }) => {
      await openPicker(page, baseURL);
      await box(page, "Bruna Souza").click();
      await box(page, "Abner").click();
      await sheet(page, l.who).getByRole("button", { name: l.save, exact: true }).click();
      await expect(sheet(page, TRASH).getByText(l.recordedYou, { exact: true })).toBeVisible();
      // The section's last row left with the Task, so the Sheet closes with no row to go back to.
      await expect(page.locator("[data-task]")).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(sheet(page, TRASH)).toHaveCount(0);
      await expect(page.locator("#today-heading")).toBeFocused();
    });

    test("Voltar returns to the Task and puts focus on the ⋯ menu button", async ({ page, baseURL }) => {
      await openPicker(page, baseURL);
      await sheet(page, l.who).getByRole("button", { name: l.back }).click();
      await expect(sheet(page, TRASH)).toBeVisible();
      await expect(page.getByRole("button", { name: l.menu })).toBeFocused();
    });

    test("an already recorded Task says so in the app's own words and offers nothing more to record", async ({ page, baseURL, fakeApi }) => {
      fakeApi.override("POST /home/chores/{id}/completions", json(409, { error: "already_recorded" }));
      await openPicker(page, baseURL);
      await sheet(page, l.who).getByRole("button", { name: l.save, exact: true }).click();
      await expect(sheet(page, TRASH).getByText(l.already, { exact: true })).toBeVisible();
      await page.getByRole("button", { name: l.menu }).click();
      await expect(page.getByRole("menuitem", { name: l.record, exact: true })).toHaveCount(0);
    });

    test("a Drained caller still has the action", async ({ page, baseURL, fakeApi }) => {
      fakeApi.state.checkIn = { date: "2030-01-15", checkedIn: true, level: "drained", restrictions: [] };
      await launchApp(page, baseURL!);
      await openRow(page).click();
      await page.getByRole("button", { name: l.menu }).click();
      await expect(page.getByRole("menuitem", { name: l.record, exact: true })).toBeEnabled();
    });

    test("offline, the action and Salvar wait", async ({ page, baseURL, context }) => {
      await openPicker(page, baseURL);
      await context.setOffline(true);
      await expect(sheet(page, l.who).getByRole("button", { name: l.save, exact: true })).toBeDisabled();
      await sheet(page, l.who).getByRole("button", { name: l.back }).click();
      await page.getByRole("button", { name: l.menu }).click();
      await expect(page.getByRole("menuitem", { name: l.record, exact: true })).toBeDisabled();
    });
  });
}

test.describe("the device's clock is in another zone", () => {
  test.use({ locale: "en-US", viewport: { width: 390, height: 844 }, fakeState: housemates(), timezoneId: "Pacific/Kiritimati" });

  test("the Completion is for the Home's day, not the device's", async ({ page, baseURL, fakeApi }) => {
    fakeApi.use(signedInHandlers);
    await seedSession(page, { email: RESIDENT_EMAIL });
    // 03:30 on the 16th at the device (UTC+14), 10:30 on the 15th in the Home's zone.
    await page.clock.setFixedTime(new Date(FAKE_NOW));
    await launchApp(page, baseURL!);
    await openRow(page).click();
    await page.getByRole("button", { name: `More actions, ${TRASH}` }).click();
    await page.getByRole("menuitem", { name: "Mark as done", exact: true }).click();
    await page.getByRole("dialog", { name: "Who did it?" }).getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("dialog", { name: TRASH }).getByText(/^Recorded for/)).toBeVisible();
    expect(records(fakeApi.requests)[0]!.body).toEqual({ on: "2030-01-15", residentIds: ["resident-2"] });
  });
});
