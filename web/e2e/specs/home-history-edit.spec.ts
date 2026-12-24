import type { Page } from "@playwright/test";
import { test, expect } from "../fixtures";
import { json } from "../mocks/api";
import { signedInHandlers } from "../mocks/handlers/signedIn";
import { RESIDENT_EMAIL, signedInResident } from "../mocks/sampleHome";
import { seedSession } from "../mocks/session";
import { launchApp } from "../pages/launch";

// What this covers, in pt-BR and English: correcting a Completion from the Histórico Sheet. Only an editable entry is
// a button, and it opens the "Corrigir conclusão" Sheet with the time and "Quem fez" (radios for a one-person Chore,
// checkboxes for a two-person one, only the Home's current Residents, "Você" marked). Saving closes the Sheet and sends
// at once only what changed, with a Desfazer toast that writes back only what was sent; a wrong count is said in the
// Sheet without a call; a server refusal of the undo is the error toast; the history shows what the server has; and
// Hoje's done cards have no Change time button.
// The app's clock is fixed at 10:30 on 2030-01-15 in the Home's zone (America/Sao_Paulo, which is also the device).

const LOCALES = [
  {
    locale: "pt-BR",
    home: "Lar",
    history: "Histórico",
    title: "Corrigir conclusão",
    time: "Concluída em",
    who: "Quem fez",
    save: "Salvar",
    undo: "Desfazer",
    corrected: "Conclusão corrigida",
    toasts: "Mensagens",
    wrongCount: "Escolha 2 moradores",
    notAResident: "Alguém que você escolheu não mora mais neste lar. Abra a lista de novo e escolha de novo.",
    you: "resident (Você)",
    yesterday: "Ontem",
    changeTime: /Mudar horário/,
  },
  {
    locale: "en-US",
    home: "Home",
    history: "History",
    title: "Fix Completion",
    time: "Completed at",
    who: "Who did it",
    save: "Save",
    undo: "Undo",
    corrected: "Completion corrected",
    toasts: "Messages",
    wrongCount: "Pick 2 Residents",
    notAResident: "Someone you picked no longer lives in this Home. Open the list again and pick again.",
    you: "resident (You)",
    yesterday: "Yesterday",
    changeTime: /Change time/,
  },
] as const;

const DISHES = "Wash the dishes";
const MOP = "Mop the floors";
const TRASH = "Take out the trash";
const PLANTS = "Water the plants";

/** Dishes (yours, one person), Mop (Bruna and you, a two-person Chore), and a trash entry beyond the 30 days. */
const withEntries = () => {
  const state = signedInResident();
  state.residents!.push({ id: "resident-3", you: false, name: "Caio Lima", photoUrl: null });
  state.chores.find((chore) => chore.name === MOP)!.people = 2;
  state.residents![0]!.completions = [{ id: "a1", choreName: DISHES, category: "kitchen", completedAt: "2030-01-15T12:15:42Z" }];
  state.residents![1]!.completions = [
    { id: "b1", choreName: MOP, category: "floors", completedAt: "2030-01-15T11:00:17Z", with: [{ id: "resident-1", name: "resident" }] },
    { id: "b3", choreName: TRASH, category: "trash", completedAt: "2029-12-01T15:00:00Z" },
  ];
  // Done by a Resident who has since left the Home: editable, with nobody to preselect.
  state.leftCompletions = [{ id: "l1", choreName: PLANTS, category: "garden", completedAt: "2030-01-14T15:00:00Z" }];
  state.dayPlan!.doneToday = [{ id: "task-a1", choreName: DISHES, completedAt: "2030-01-15T12:15:42Z", category: "kitchen", with: [] }];
  return state;
};

const nav = (page: Page, name: string) => page.getByRole("navigation").getByRole("link", { name, exact: true });
const patches = (requests: { method: string; path: string; body: unknown }[]) => requests.filter((r) => r.method === "PATCH");

for (const l of LOCALES) {
  test.describe(l.locale, () => {
    test.use({ locale: l.locale, viewport: { width: 390, height: 844 }, fakeState: withEntries() });

    test.beforeEach(async ({ page, fakeApi }) => {
      fakeApi.use(signedInHandlers);
      await seedSession(page, { email: RESIDENT_EMAIL });
      await page.clock.setFixedTime(new Date("2030-01-15T10:30:00-03:00"));
    });

    async function openHistory(page: Page, baseURL: string | undefined) {
      await launchApp(page, baseURL!);
      await nav(page, l.home).click();
      await page.getByRole("button", { name: new RegExp(`^${l.history}`) }).click();
      const sheet = page.getByRole("dialog", { name: l.history });
      await expect(sheet.getByRole("listitem")).toHaveCount(4);
      return sheet;
    }
    const entry = (sheet: ReturnType<Page["getByRole"]>, chore: string) => sheet.getByRole("button", { name: new RegExp(`^${chore}`) });
    const edit = (page: Page) => page.getByRole("dialog", { name: l.title });
    const toast = (page: Page, text: string) => page.getByText(text, { exact: true }).filter({ visible: true });
    const undo = (page: Page) => page.getByRole("button", { name: l.undo, exact: true });

    test("an editable entry is a button that opens the Sheet, and focus returns to it; an old one opens nothing", async ({ page, baseURL }) => {
      const sheet = await openHistory(page, baseURL);
      await expect(entry(sheet, DISHES)).toHaveAttribute("aria-haspopup", "dialog");
      await expect(sheet.getByRole("button", { name: new RegExp(`^${TRASH}`) })).toHaveCount(0);
      await expect(sheet.getByRole("listitem").filter({ hasText: TRASH })).toHaveCount(1);
      await entry(sheet, DISHES).click();
      await expect(edit(page)).toBeVisible();
      await expect(edit(page).getByLabel(l.time)).toHaveValue("2030-01-15T09:15");
      await page.keyboard.press("Escape");
      await expect(edit(page)).toHaveCount(0);
      await expect(entry(sheet, DISHES)).toBeFocused();
    });

    test("lists only current Residents as radios for a one-person Chore, with you marked", async ({ page, baseURL }) => {
      const sheet = await openHistory(page, baseURL);
      await entry(sheet, DISHES).click();
      const radios = edit(page).getByRole("radiogroup").getByRole("radio");
      await expect(radios).toHaveCount(3);
      await expect(edit(page).getByRole("radio", { name: l.you })).toBeChecked();
      await expect(edit(page).getByRole("radio", { name: "Caio Lima" })).not.toBeChecked();
    });

    test("edits the time, sends only it, and Desfazer writes only the time back", async ({ page, baseURL, fakeApi }) => {
      const sheet = await openHistory(page, baseURL);
      await entry(sheet, DISHES).click();
      await edit(page).getByLabel(l.time).fill("2030-01-14T18:00");
      await edit(page).getByRole("button", { name: l.save }).click();
      await expect(edit(page)).toHaveCount(0);
      await expect(toast(page, l.corrected)).toBeVisible();
      expect(patches(fakeApi.requests).map((r) => r.body)).toEqual([{ completedAt: "2030-01-14T21:00:00.000Z" }]);
      await expect(sheet.getByRole("region", { name: l.yesterday }).getByRole("listitem").filter({ hasText: DISHES })).toHaveCount(1);

      await undo(page).click();
      await expect(sheet.getByRole("region", { name: l.yesterday }).getByRole("listitem").filter({ hasText: DISHES })).toHaveCount(0);
      expect(patches(fakeApi.requests).map((r) => r.body)).toEqual([{ completedAt: "2030-01-14T21:00:00.000Z" }, { completedAt: "2030-01-15T12:15:42Z" }]);
    });

    test("a correction's Toast closes by itself after 3 seconds and sends no second write", async ({ page, baseURL, fakeApi }) => {
      const sheet = await openHistory(page, baseURL);
      await entry(sheet, DISHES).click();
      await edit(page).getByLabel(l.time).fill("2030-01-14T18:00");
      await edit(page).getByRole("button", { name: l.save }).click();
      await expect(toast(page, l.corrected)).toBeVisible();
      await expect(toast(page, l.corrected)).toHaveCount(0, { timeout: 4_000 });
      await page.waitForTimeout(300);
      expect(patches(fakeApi.requests)).toHaveLength(1);
    });

    test("edits who did a one-person entry, sends only the Residents, and Desfazer restores them", async ({ page, baseURL, fakeApi }) => {
      const sheet = await openHistory(page, baseURL);
      await entry(sheet, DISHES).click();
      await edit(page).getByRole("radio", { name: "Caio Lima" }).check({ force: true });
      await edit(page).getByRole("button", { name: l.save }).click();
      await expect(toast(page, l.corrected)).toBeVisible();
      expect(patches(fakeApi.requests).map((r) => r.body)).toEqual([{ residentIds: ["resident-3"] }]);
      await expect(sheet.getByRole("listitem").filter({ hasText: DISHES })).toContainText("Caio Lima");

      await undo(page).click();
      await expect(sheet.getByRole("listitem").filter({ hasText: DISHES })).not.toContainText("Caio Lima");
      expect(patches(fakeApi.requests).map((r) => r.body)).toEqual([{ residentIds: ["resident-3"] }, { residentIds: ["resident-1"] }]);
    });

    test("Desfazer is reached by Tab and F8 reaches the Toasts, with the Histórico Sheet open", async ({ page, baseURL, fakeApi }) => {
      const sheet = await openHistory(page, baseURL);
      await entry(sheet, DISHES).click();
      await edit(page).getByRole("radio", { name: "Caio Lima" }).check({ force: true });
      await edit(page).getByRole("button", { name: l.save }).click();
      await expect(edit(page)).toHaveCount(0);
      await expect(undo(page)).toBeVisible();

      const focused = () => undo(page).evaluate((button) => button === document.activeElement);
      for (let presses = 0; presses < 20 && !(await focused()); presses++) await page.keyboard.press("Tab");
      await expect(undo(page)).toBeFocused();
      await page.keyboard.press("Enter");
      await expect.poll(() => patches(fakeApi.requests).map((r) => r.body)).toEqual([{ residentIds: ["resident-3"] }, { residentIds: ["resident-1"] }]);
      await expect(sheet).toBeVisible();

      await page.keyboard.press("F8");
      await expect(page.getByRole("region", { name: l.toasts }).getByRole("list")).toBeFocused();
    });

    test("edits who did a two-person entry, and says a wrong count in the Sheet without a call", async ({ page, baseURL, fakeApi }) => {
      const sheet = await openHistory(page, baseURL);
      await entry(sheet, MOP).click();
      const boxes = edit(page).getByRole("group", { name: l.who }).getByRole("checkbox");
      await expect(boxes).toHaveCount(3);
      await expect(edit(page).getByRole("checkbox", { name: "Bruna Souza" })).toBeChecked();

      await edit(page).getByRole("checkbox", { name: "Bruna Souza" }).click();
      await edit(page).getByRole("button", { name: l.save }).click();
      await expect(edit(page).getByText(l.wrongCount)).toBeVisible();
      expect(patches(fakeApi.requests)).toHaveLength(0);

      await edit(page).getByRole("checkbox", { name: "Caio Lima" }).click();
      await edit(page).getByRole("button", { name: l.save }).click();
      await expect(toast(page, l.corrected)).toBeVisible();
      expect(patches(fakeApi.requests).map((r) => r.body)).toEqual([{ residentIds: ["resident-1", "resident-3"] }]);
      await expect(sheet.getByRole("listitem").filter({ hasText: MOP })).toContainText("Caio Lima");
    });

    test("changing only the time of an entry whose Resident left sends only the time", async ({ page, baseURL, fakeApi }) => {
      const sheet = await openHistory(page, baseURL);
      await entry(sheet, PLANTS).click();
      await edit(page).getByLabel(l.time).fill("2030-01-14T10:00");
      await edit(page).getByRole("button", { name: l.save }).click();
      await expect(edit(page)).toHaveCount(0);
      await expect(toast(page, l.corrected)).toBeVisible();
      expect(patches(fakeApi.requests).map((r) => r.body)).toEqual([{ completedAt: "2030-01-14T13:00:00.000Z" }]);
    });

    test("saving with nothing changed just closes the Sheet", async ({ page, baseURL, fakeApi }) => {
      const sheet = await openHistory(page, baseURL);
      await entry(sheet, DISHES).click();
      await edit(page).getByRole("button", { name: l.save }).click();
      await expect(edit(page)).toHaveCount(0);
      expect(patches(fakeApi.requests)).toHaveLength(0);
    });

    test("a time changed and then put back is not sent", async ({ page, baseURL, fakeApi }) => {
      const sheet = await openHistory(page, baseURL);
      await entry(sheet, DISHES).click();
      await edit(page).getByLabel(l.time).fill("2030-01-14T18:00");
      await edit(page).getByLabel(l.time).fill("2030-01-15T09:15");
      await edit(page).getByRole("radio", { name: "Caio Lima" }).check({ force: true });
      await edit(page).getByRole("button", { name: l.save }).click();
      await expect(toast(page, l.corrected)).toBeVisible();
      expect(patches(fakeApi.requests).map((r) => r.body)).toEqual([{ residentIds: ["resident-3"] }]);
    });

    test("a Desfazer the server refuses is the error toast, and the entry stays as the server has it", async ({ page, baseURL, fakeApi }) => {
      const sheet = await openHistory(page, baseURL);
      await entry(sheet, DISHES).click();
      await edit(page).getByRole("radio", { name: "Caio Lima" }).check({ force: true });
      await edit(page).getByRole("button", { name: l.save }).click();
      await expect(toast(page, l.corrected)).toBeVisible();

      // Caio left the Home meanwhile.
      fakeApi.on("PATCH /home/completions/{id}", () => json(400, { error: "not_a_resident" }));
      await undo(page).click();
      await expect(toast(page, l.notAResident)).toBeVisible();
      await expect(sheet.getByRole("listitem").filter({ hasText: DISHES })).toContainText("Caio Lima");
    });

    test("a refused save is the error toast too", async ({ page, baseURL, fakeApi }) => {
      const sheet = await openHistory(page, baseURL);
      fakeApi.on("PATCH /home/completions/{id}", () => json(400, { error: "not_a_resident" }));
      await entry(sheet, DISHES).click();
      await edit(page).getByRole("radio", { name: "Caio Lima" }).check({ force: true });
      await edit(page).getByRole("button", { name: l.save }).click();
      await expect(toast(page, l.notAResident)).toBeVisible();
      await expect(sheet.getByRole("listitem").filter({ hasText: DISHES })).not.toContainText("Caio Lima");
    });

    test("Hoje's done cards no longer offer Change time", async ({ page, baseURL }) => {
      await launchApp(page, baseURL!);
      await expect(page.getByText(DISHES, { exact: true }).first()).toBeVisible();
      await expect(page.getByRole("button", { name: l.changeTime })).toHaveCount(0);
    });
  });
}
