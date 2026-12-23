import type { Page } from "@playwright/test";
import { test, expect } from "../fixtures";
import { json } from "../mocks/api";
import { signedInHandlers } from "../mocks/handlers/signedIn";
import { RESIDENT_EMAIL, signedInResident } from "../mocks/sampleHome";
import { seedSession } from "../mocks/session";
import { visit } from "../pages/launch";

// What this covers: the Home settings Sheet, a form. "Salvar" is off until something changed; saving sends one `PUT /home`
// with the name, zone and time, closes the Sheet, and a Toast offers Desfazer, which sends every previous field back. A
// refused write keeps the Sheet open: the API's field errors sit on their fields and any other failure is a Toast, with
// the old values back on the Home tab. The time picker lists every 15 minutes. Leave still asks first, in a Dialog.

const LOCALES = [
  { locale: "pt-BR", settings: "Ajustes do lar", name: "Nome do lar", time: "Horário do plano", zone: "Fuso horário", save: "Salvar", undo: "Desfazer", at0645: "6:45", at0700: "7:00", tooLong: "O nome pode ter até 40 caracteres.", saved: "Ajustes do lar salvos.", zoneError: "Esse fuso horário não foi reconhecido. Escolha um da lista.", leave: "Sair deste lar", cancel: "Cancelar", nothing: "nada mudou", title: "Casa nova" },
  { locale: "en-US", settings: "Home settings", name: "Home name", time: "Plan time", zone: "Time zone", save: "Save", undo: "Undo", at0645: "6:45 AM", at0700: "7:00 AM", tooLong: "The name can have up to 40 characters.", saved: "Home settings saved.", zoneError: "That time zone is not recognised. Choose one from the list.", leave: "Leave this Home", cancel: "Cancel", nothing: "nothing changed", title: "New home" },
] as const;

const puts = (requests: { method: string; path: string; body: unknown }[]) => requests.filter((r) => r.method === "PUT" && r.path === "/home").map((r) => r.body);
const open = async (page: Page, name: string) => {
  await page.getByRole("button", { name: new RegExp(`^${name}`) }).click();
  return page.getByRole("dialog");
};

for (const l of LOCALES) {
  test.describe(l.locale, () => {
    test.use({ locale: l.locale, viewport: { width: 390, height: 844 }, fakeState: { ...signedInResident(), home: { ...signedInResident().home!, name: "Nosso lar" } } });

    test.beforeEach(async ({ page, fakeApi }) => {
      fakeApi.use(signedInHandlers);
      await seedSession(page, { email: RESIDENT_EMAIL });
    });

    test("the time picker lists 96 slots, from midnight to 23:45", async ({ page }) => {
      await visit(page, "/home");
      const sheet = await open(page, l.settings);
      await sheet.getByRole("combobox", { name: l.time, exact: true }).click();
      const options = page.getByRole("option");
      await expect(options).toHaveCount(96);
      await expect(options.last()).toContainText(l.locale === "pt-BR" ? "23:45" : "11:45 PM");
    });

    test("Salvar is off until something changed, and the name field starts with the Home's name", async ({ page }) => {
      await visit(page, "/home");
      const sheet = await open(page, l.settings);
      await expect(sheet.getByRole("textbox", { name: l.name })).toHaveValue("Nosso lar");
      const save = sheet.getByRole("button", { name: l.save });
      await expect(save).toBeDisabled();
      await sheet.getByRole("textbox", { name: l.name }).fill("Casa");
      await expect(save).toBeEnabled();
      await sheet.getByRole("textbox", { name: l.name }).fill("Nosso lar");
      await expect(save).toBeDisabled();
    });

    test("a 41st character shows the limit on the name, before Salvar, which is off", async ({ page, fakeApi }) => {
      await visit(page, "/home");
      const sheet = await open(page, l.settings);
      const name = sheet.getByRole("textbox", { name: l.name });
      await name.fill("x".repeat(41));

      await expect(name).toHaveAccessibleDescription(l.tooLong);
      await expect(sheet.getByRole("button", { name: l.save })).toBeDisabled();
      await name.press("Enter");
      expect(puts(fakeApi.requests)).toEqual([]);
    });

    test.describe("on a device in another zone", () => {
      test.use({ timezoneId: "Europe/Lisbon" });

      test("the zone list starts with the Home's, the device's, then Brazil's", async ({ page }) => {
        await visit(page, "/home");
        const sheet = await open(page, l.settings);
        await sheet.getByRole("combobox", { name: l.zone, exact: true }).click();
        const first = (await page.getByRole("option").allTextContents()).slice(0, 4);
        expect(first).toEqual(["America/Sao Paulo", "Europe/Lisbon", "America/Araguaina", "America/Bahia"]);
      });
    });

    test("saving sends the whole settings once and closes; Desfazer sends every previous field back", async ({ page, fakeApi }) => {
      await visit(page, "/home");
      const sheet = await open(page, l.settings);
      await sheet.getByRole("textbox", { name: l.name }).fill(l.title);
      await sheet.getByRole("combobox", { name: l.time, exact: true }).click();
      await page.getByRole("option", { name: l.at0645, exact: true }).click();
      // Nothing is sent until Salvar.
      expect(puts(fakeApi.requests)).toEqual([]);
      await sheet.getByRole("button", { name: l.save }).click();

      await expect.poll(() => puts(fakeApi.requests)).toEqual([{ name: l.title, timezone: "America/Sao_Paulo", allocationTime: "06:45" }]);
      await expect(sheet).toHaveCount(0);
      await expect(page.getByRole("heading", { level: 1, name: l.title })).toBeVisible();
      await expect(page.getByText(l.saved, { exact: true })).toBeVisible();
      await page.getByRole("button", { name: l.undo }).click();

      await expect.poll(() => puts(fakeApi.requests).length).toBe(2);
      expect(puts(fakeApi.requests)[1]).toEqual({ name: "Nosso lar", timezone: "America/Sao_Paulo", allocationTime: "07:00" });
      expect(fakeApi.state.home).toMatchObject({ name: "Nosso lar", allocationTime: "07:00" });
      await expect(page.getByRole("heading", { level: 1, name: "Nosso lar" })).toBeVisible();
      const again = await open(page, l.settings);
      await expect(again.getByRole("textbox", { name: l.name })).toHaveValue("Nosso lar");
      await expect(again.getByRole("combobox", { name: l.time, exact: true })).toContainText(l.at0700);
    });

    test("the API's field error stays on its field with the Sheet open, and nothing changes behind it", async ({ page, fakeApi }) => {
      fakeApi.override("PUT /home", json(400, { error: "invalid home", fields: { timezone: "unknown" } }), { once: true });
      await visit(page, "/home");
      const sheet = await open(page, l.settings);
      await sheet.getByRole("textbox", { name: l.name }).fill(l.title);
      await sheet.getByRole("button", { name: l.save }).click();

      await expect(sheet.getByRole("alert")).toHaveText(l.zoneError);
      await expect(sheet.getByRole("combobox", { name: l.zone, exact: true })).toHaveAccessibleDescription(l.zoneError);
      // The Sheet is modal, so the page behind it is hidden from the accessibility tree.
      await expect(page.getByRole("heading", { level: 1, name: "Nosso lar", includeHidden: true })).toBeVisible();
      expect(fakeApi.state.home?.name).toBe("Nosso lar");
      // The typed name is still there to send again.
      await expect(sheet.getByRole("textbox", { name: l.name })).toHaveValue(l.title);
    });

    test("another refusal says so in a Toast, keeps the Sheet open and the old values on the Home tab", async ({ page, fakeApi }) => {
      fakeApi.override("PUT /home", json(500, { error: "internal error" }), { once: true });
      await visit(page, "/home");
      const sheet = await open(page, l.settings);
      await sheet.getByRole("combobox", { name: l.time, exact: true }).click();
      await page.getByRole("option", { name: l.at0645, exact: true }).click();
      await sheet.getByRole("button", { name: l.save }).click();

      await expect(page.getByText(new RegExp(l.nothing)).first()).toBeVisible();
      await expect(sheet).toBeVisible();
      expect(fakeApi.state.home?.allocationTime).toBe("07:00");
      await expect(page.getByText(/7:00/).first()).toBeVisible();
    });

    test("Leave still asks for confirmation before anything is sent", async ({ page, fakeApi }) => {
      await visit(page, "/home");
      await open(page, l.leave);
      const dialog = page.getByRole("alertdialog");
      await expect(dialog).toBeVisible();
      expect(fakeApi.requests.filter((r) => r.method === "DELETE")).toHaveLength(0);
      await dialog.getByRole("button", { name: l.cancel }).click();
      await expect(dialog).toHaveCount(0);
      expect(fakeApi.requests.filter((r) => r.method === "DELETE")).toHaveLength(0);
    });
  });
}
