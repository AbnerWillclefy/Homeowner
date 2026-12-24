import type { Page } from "@playwright/test";
import { test, expect } from "../fixtures";
import { fieldErrors } from "../mocks/api";
import { catalogHandlers } from "../mocks/handlers/catalog";
import { signedInHandlers } from "../mocks/handlers/signedIn";
import { RESIDENT_EMAIL, signedInResident } from "../mocks/sampleHome";
import { seedSession } from "../mocks/session";
import { chooseCategory, deleteFromMenu } from "../pages/choreSheet";
import { launchApp } from "../pages/launch";
import { tabs } from "../pages/tabs";

// What this covers: the Chores screen's search, Category chips, "+" menu, the Chore Sheet, and a delete that is held
// for Undo. The delete rows pin the held write: Undo sends nothing, the Toast has no timer, and closing it sends exactly one DELETE.

test.use({ fakeState: signedInResident() });

test.beforeEach(async ({ page, baseURL, fakeApi }) => {
  fakeApi.use(signedInHandlers);
  fakeApi.use(catalogHandlers);
  await seedSession(page, { email: RESIDENT_EMAIL });
  await launchApp(page, baseURL!);
  // The second link of the Main bar is Chores in either locale.
  const tab = page.getByRole("navigation").getByRole("link").nth(1);
  await tab.click();
  await expect(tabs.chores.chore(page, "Wash the dishes")).toBeVisible();
  // The app moves the focus off the tab just after the list is drawn, and would take a key meant for a row.
  await expect(tab).not.toBeFocused();
});

// Closing the delete's Toast is what sends it; an earlier "saved" Toast has its own Dismiss button.
const closeDeleteToast = (page: Page) =>
  page.getByRole("listitem").filter({ hasText: "deleted." }).getByRole("button", { name: "Dismiss message" }).click();
const deletes = (requests: { method: string }[]) => requests.filter((r) => r.method === "DELETE").length;

test("search finds a Chore by part of its name, ignoring case, and offers to clear when nothing matches", async ({ page }) => {
  const search = page.getByRole("searchbox", { name: "Search Chores" });
  await search.fill("MOP");
  await expect(tabs.chores.chore(page, "Mop the floors")).toBeVisible();
  await expect(tabs.chores.chore(page, "Wash the dishes")).toHaveCount(0);

  await search.fill("zzz");
  await expect(page.getByText("No Chores found")).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(search).toHaveValue("");
  await expect(tabs.chores.chore(page, "Wash the dishes")).toBeVisible();
});

test("a Category chip keeps only that Category's group, and All shows them again", async ({ page }) => {
  const filter = page.getByRole("group", { name: "Filter by Category" });
  await filter.getByRole("button", { name: "Floors" }).click();
  await expect(filter.getByRole("button", { name: "Floors" })).toHaveAttribute("aria-pressed", "true");
  await expect(tabs.chores.chore(page, "Mop the floors")).toBeVisible();
  await expect(tabs.chores.chore(page, "Wash the dishes")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 2, name: "Floors · 1" })).toBeVisible();

  await filter.getByRole("button", { name: "All" }).click();
  await expect(tabs.chores.chore(page, "Wash the dishes")).toBeVisible();
});

test("a row starts with the Chore's name, under the heading that names its Category", async ({ page }) => {
  const kitchen = page.getByRole("region", { name: /^Kitchen · / });
  await expect(kitchen.getByRole("button", { name: /^Wash the dishes/ })).toBeVisible();
  await expect(kitchen.getByRole("button", { name: /^Wash the dishes/ })).not.toContainText("Kitchen");
});

test("the + menu offers a new Chore and the Catalog, and focus comes back to + from the Catalog page and from a Sheet", async ({ page }) => {
  const add = page.getByRole("button", { name: "Add a Chore" });
  await add.click();
  await expect(page.getByRole("menuitem")).toHaveText(["New Chore", "From the Catalog"]);
  await page.getByRole("menuitem", { name: "From the Catalog" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "About your Home" })).toBeVisible();
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await page.getByRole("link", { name: "Chores", exact: true }).click();
  await expect(add).toBeFocused();

  await add.click();
  await page.getByRole("menuitem", { name: "New Chore" }).click();
  await expect(page.getByRole("dialog", { name: "Add a Chore" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(add).toBeFocused();
});

for (const width of [390, 1280]) {
  test.describe(`the Chore Sheet of a row at ${width}px`, () => {
    test.use({ viewport: { width, height: 844 } });

    test("gives the focus back to the row after Escape, Close and Save, from the keyboard", async ({ page }) => {
      const row = page.getByRole("button", { name: /^Mop the floors/ });
      const sheet = page.getByRole("dialog");
      const open = async () => {
        await row.press("Enter");
        await expect(sheet).toBeFocused();
      };
      await open();
      await page.keyboard.press("Escape");
      await expect(row).toBeFocused();
      await open();
      await sheet.getByRole("button", { name: "Close" }).press("Enter");
      await expect(row).toBeFocused();
      await open();
      await sheet.getByRole("button", { name: "Save" }).press("Enter");
      await expect(sheet).toHaveCount(0);
      await expect(row).toBeFocused();
    });
  });
}

test("a Sheet that is refused stays open with the error and what was typed", async ({ page }) => {
  await page.getByRole("button", { name: "Add a Chore" }).click();
  await page.getByRole("menuitem", { name: "New Chore" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Name").fill("Dust");
  await sheet.getByRole("button", { name: "Add Chore" }).click();
  await expect(sheet.getByRole("alert").first()).toBeVisible();
  await expect(sheet.getByLabel("Name")).toHaveValue("Dust");
});

test("opening another Chore starts its Sheet from that Chore's values", async ({ page }) => {
  await tabs.chores.row(page, "Wash the dishes").click();
  await expect(page.getByRole("dialog").getByLabel("Name")).toHaveValue("Wash the dishes");
  await page.keyboard.press("Escape");
  await tabs.chores.row(page, "Mop the floors").click();
  await expect(page.getByRole("dialog").getByLabel("Name")).toHaveValue("Mop the floors");
});

test("delete shows the row gone at once, and Undo brings it back with no DELETE sent", async ({ page, fakeApi }) => {
  await tabs.chores.row(page, "Wash the dishes").click();
  await deleteFromMenu(page);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: "Chores" })).toBeFocused();
  await expect(tabs.chores.chore(page, "Wash the dishes")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(tabs.chores.chore(page, "Wash the dishes")).toBeVisible();
  // Give a wrongly sent write time to arrive.
  await page.waitForTimeout(300);
  expect(deletes(fakeApi.requests)).toBe(0);
});

test("delete then closing the Toast sends one DELETE and the row stays gone", async ({ page, fakeApi }) => {
  await tabs.chores.row(page, "Wash the dishes").click();
  await deleteFromMenu(page);
  await expect(page.getByText("Wash the dishes deleted. Its Tasks leave today's plan.", { exact: true })).toBeVisible();
  expect(deletes(fakeApi.requests)).toBe(0);
  await closeDeleteToast(page);
  await expect.poll(() => deletes(fakeApi.requests)).toBe(1);
  await expect(tabs.chores.chore(page, "Wash the dishes")).toHaveCount(0);
  await expect(tabs.chores.chore(page, "Mop the floors")).toBeVisible();
});

test("a Chore delete's Toast has no time limit: after 5s it is still up and nothing was sent", async ({ page, fakeApi }) => {
  await tabs.chores.row(page, "Wash the dishes").click();
  await deleteFromMenu(page);
  const toast = page.getByText("Wash the dishes deleted. Its Tasks leave today's plan.", { exact: true });
  await expect(toast).toBeVisible();
  await page.waitForTimeout(5_000);
  await expect(toast).toBeVisible();
  expect(deletes(fakeApi.requests)).toBe(0);
  await closeDeleteToast(page);
  await expect.poll(() => deletes(fakeApi.requests)).toBe(1);
});

test("the stepper sets the days: from every day to 3 with +, and the row says so", async ({ page }) => {
  await tabs.chores.row(page, "Wash the dishes").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "More days" }).click();
  await dialog.getByRole("button", { name: "More days" }).click();
  await expect(dialog.getByRole("status").filter({ hasText: "3" })).toBeVisible();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(tabs.chores.row(page, "Wash the dishes")).toContainText("Every 3 days");
});

test("a Home with no Chores shows the first-use state with a way to add one", async ({ page, fakeApi }) => {
  for (const name of ["Wash the dishes", "Mop the floors", "Take out the trash"]) {
    await tabs.chores.row(page, name).click();
    await deleteFromMenu(page);
  }
  // The held delete is sent when the next one starts, so two have gone and one is held until the Toast closes.
  await expect(tabs.chores.empty(page)).toBeVisible();
  await expect(page.getByRole("searchbox")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add a Chore", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Suggest Chores" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "About your Home" })).toBeVisible();
  await page.getByRole("link", { name: "Skip and add Chores later" }).click();
  await expect(page.getByRole("button", { name: "Suggest Chores" })).toBeFocused();
  await page.getByRole("button", { name: "Start from scratch" }).click();
  await expect(page.getByRole("dialog", { name: "Add a Chore" })).toBeVisible();
  // Opening the Catalog page leaves the tab, which sends the delete still held for Desfazer.
  expect(deletes(fakeApi.requests)).toBe(3);
});

// The same screen on a 390px phone in pt-BR, where "+" and the Sheets open as bottom drawers and the words are longest.
test.describe("pt-BR on a phone", () => {
  test.use({ locale: "pt-BR", viewport: { width: 390, height: 844 } });

  test("search, chip, + drawer, the Sheet and Desfazer work, and the page does not scroll sideways", async ({ page, fakeApi }) => {
    await expect(page.getByRole("heading", { level: 1, name: "Afazeres" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

    await page.getByRole("searchbox", { name: "Buscar afazer" }).fill("MOP");
    await expect(tabs.chores.chore(page, "Mop the floors")).toBeVisible();
    await expect(tabs.chores.chore(page, "Wash the dishes")).toHaveCount(0);
    await page.getByRole("button", { name: "Limpar a busca" }).click();
    await page.getByRole("group", { name: "Filtrar por categoria" }).getByRole("button", { name: "Pisos" }).click();
    await expect(tabs.chores.chore(page, "Wash the dishes")).toHaveCount(0);
    await page.getByRole("group", { name: "Filtrar por categoria" }).getByRole("button", { name: "Todas" }).click();

    await page.getByRole("button", { name: "Adicionar afazer" }).click();
    await expect(page.getByRole("dialog", { name: "Adicionar afazer" }).getByRole("button")).toHaveText(["Fechar", "Novo afazer", "Do Catálogo"]);
    await page.getByRole("button", { name: "Novo afazer" }).click();
    await expect(page.getByRole("dialog", { name: "Adicionar afazer" }).getByLabel("Nome")).toBeVisible();
    await page.getByRole("button", { name: "Fechar" }).click();

    await tabs.chores.row(page, "Wash the dishes").click();
    await deleteFromMenu(page, { menu: "Mais ações", item: "Excluir afazer" });
    await expect(tabs.chores.chore(page, "Wash the dishes")).toHaveCount(0);
    await page.getByRole("button", { name: "Desfazer" }).click();
    await expect(tabs.chores.chore(page, "Wash the dishes")).toBeVisible();
    await page.waitForTimeout(300);
    expect(deletes(fakeApi.requests)).toBe(0);
  });

  test("the stepper's days show in pt-BR: 3 dias a cada vez", async ({ page }) => {
    await tabs.chores.row(page, "Wash the dishes").click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Mais dias" }).click();
    await dialog.getByRole("button", { name: "Mais dias" }).click();
    await dialog.getByRole("button", { name: "Salvar" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(tabs.chores.row(page, "Wash the dishes")).toContainText("A cada 3 dias");
  });

  test("a very long name and caption stay on one line each, and the row still opens the Sheet with the full name", async ({ page, fakeApi }) => {
    const name = "Limpar ".repeat(17).trim();
    fakeApi.state.residents![1]!.name = "Maria Aparecida da Conceição Albuquerque de Souza Pereira";
    fakeApi.state.chores.push({ ...fakeApi.state.chores[0]!, id: "long", name, responsibleResidentId: "resident-2" });
    await page.reload();
    const title = tabs.chores.chore(page, name);
    await expect(title).toBeVisible();
    const cut = (el: Element) => el.getBoundingClientRect().height <= parseFloat(getComputedStyle(el).lineHeight) + 1 && el.scrollWidth > el.clientWidth;
    expect(await title.evaluate(cut)).toBe(true);
    expect(await title.locator("xpath=following-sibling::*").evaluate(cut)).toBe(true);
    expect((await tabs.chores.row(page, name).boundingBox())!.height).toBe(64);
    expect((await tabs.chores.row(page, name).locator("xpath=..").boundingBox())!.height).toBe(64);
    await tabs.chores.row(page, name).click();
    await expect(page.getByRole("dialog").getByLabel("Nome")).toHaveValue(name);
  });
});

// An empty Category is not a failed search. "pets" has the longest pt-BR Category name and no Chore in the sample Home.
for (const l of [
  {
    locale: "pt-BR",
    filter: "Filtrar por categoria",
    chip: "Animais de estimação",
    empty: "Nenhum afazer em Animais de estimação ainda",
    add: "Adicionar afazer",
    create: "Novo afazer",
    search: "Buscar afazer",
    none: "Nenhum afazer encontrado",
    clear: "Limpar filtros",
    name: "Nome",
    category: "Categoria",
    placeholder: "Escolha uma categoria",
  },
  {
    locale: "en-US",
    filter: "Filter by Category",
    chip: "Pets",
    empty: "No Chores in Pets yet",
    add: "Add a Chore",
    create: "New Chore",
    search: "Search Chores",
    none: "No Chores found",
    clear: "Clear filters",
    name: "Name",
    category: "Category",
    placeholder: "Choose a Category",
  },
] as const) {
  test.describe(`an empty Category, ${l.locale} at 320px`, () => {
    test.use({ locale: l.locale, viewport: { width: 320, height: 568 } });

    test("says so and offers to add a Chore with that Category chosen", async ({ page }) => {
      const chip = page.getByRole("group", { name: l.filter }).getByRole("button", { name: l.chip });
      await chip.click();
      await expect(page.getByText(l.empty, { exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: l.clear })).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

      // The empty state's button has the same name as "+".
      const plus = page.locator("#chores-add").getByRole("button", { name: l.add });
      const add = page.getByRole("button", { name: l.add, exact: true }).and(page.locator("button:not(#chores-add button)"));
      const sheet = page.getByRole("dialog");
      await add.click();
      await expect(sheet.getByRole("combobox", { name: l.category })).toHaveText(l.chip);
      await page.keyboard.press("Escape");
      await expect(sheet).toHaveCount(0);
      await expect(add).toBeFocused();

      await add.click();
      await sheet.getByLabel(l.name).fill("Feed the cat");
      await sheet.locator('button[type="submit"]').click();
      await expect(sheet).toHaveCount(0);
      await expect(tabs.chores.chore(page, "Feed the cat")).toBeVisible();
      await expect(chip).toHaveAttribute("aria-pressed", "true");
      await expect(plus).toBeFocused();
    });

    test("a search with no match still offers to clear, and + opens with no Category", async ({ page }) => {
      const chip = page.getByRole("group", { name: l.filter }).getByRole("button", { name: l.chip });
      const search = page.getByRole("searchbox", { name: l.search });
      await chip.click();
      await search.fill("  ");
      await expect(page.getByText(l.empty, { exact: true })).toBeVisible();

      await search.fill("zzz");
      await expect(page.getByText(l.none, { exact: true })).toBeVisible();
      await expect(page.getByText(l.empty, { exact: true })).toHaveCount(0);
      await page.getByRole("button", { name: l.clear }).click();
      await search.fill("zzz");
      await expect(page.getByText(l.none, { exact: true })).toBeVisible();
      await search.fill("");

      await chip.click();
      await page.locator("#chores-add").getByRole("button", { name: l.add }).click();
      await page.getByRole("button", { name: l.create }).or(page.getByRole("menuitem", { name: l.create })).click();
      await expect(page.getByRole("dialog").getByRole("combobox", { name: l.category })).toHaveText(l.placeholder);
    });
  });
}

// A save that did not go through says so above the Save button, wherever the form is scrolled.
for (const l of [
  {
    locale: "pt-BR",
    add: "Adicionar afazer",
    create: "Novo afazer",
    name: "Nome",
    category: "Categoria",
    save: "Salvar",
    offline: /^O afazer não foi salvo porque o Homeowner não consegue falar com o serviço\./,
    summary: "Alguns dados precisam de ajuste. Confira os campos marcados.",
    responsible: "Responsável",
    restricted: "Bruna Souza tem restrição neste afazer. Escolha outro morador ou Ninguém.",
    weekdays: "Um dos dias não é válido. Desmarque-o e tente de novo.",
  },
  {
    locale: "en-US",
    add: "Add a Chore",
    create: "New Chore",
    name: "Name",
    category: "Category",
    save: "Save",
    offline: /^The Chore was not saved because Homeowner cannot reach the service\./,
    summary: "Some details need fixing. Check the marked fields.",
    responsible: "Responsible",
    restricted: "Bruna Souza has a Restriction on this Chore. Pick someone else, or Nobody.",
    weekdays: "One of the days is not valid. Untick it and try again.",
  },
] as const) {
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 320, height: 568 },
  ]) {
    test.describe(`a save that fails, ${l.locale} at ${viewport.width}px`, () => {
      test.use({ locale: l.locale, viewport });

      test("a create with no connection says so on screen and keeps what was typed", async ({ page }) => {
        await page.route(/\/home\/chores$/, (route) => (route.request().method() === "POST" ? route.abort("internetdisconnected") : route.fallback()));
        await page.getByRole("button", { name: l.add, exact: true }).click();
        await page.getByRole("button", { name: l.create }).click();
        const sheet = page.getByRole("dialog");
        await sheet.getByLabel(l.name).fill("Dust");
        await chooseCategory(page, 0, l.category);
        await sheet.locator('button[type="submit"]').click();
        await expect(sheet.getByRole("alert")).toHaveText(l.offline);
        await expect(sheet.getByRole("alert")).toBeInViewport({ ratio: 1 });
        await expect(sheet.locator('button[type="submit"]')).toBeInViewport({ ratio: 1 });
        await expect(sheet.getByLabel(l.name)).toHaveValue("Dust");
      });

      test("an edit with a refused weekday shows the summary on screen and the error at the field", async ({ page, fakeApi }) => {
        fakeApi.override("PUT /home/chores/{id}", fieldErrors({ allowedWeekdays: "invalid" }));
        await tabs.chores.row(page, "Wash the dishes").click();
        const sheet = page.getByRole("dialog");
        await sheet.getByRole("button", { name: l.save, exact: true }).click();
        const summary = sheet.getByText(l.summary, { exact: true });
        await expect(summary).toBeInViewport({ ratio: 1 });
        await expect(sheet.getByText(l.weekdays, { exact: true })).toBeVisible();
      });

      test("an edit with a refused Responsible shows the summary on screen and the error at the field", async ({ page, fakeApi }) => {
        fakeApi.state.restrictions = { "resident-2:chore-1": { restrictedBy: [], restrictedByChore: true } };
        await tabs.chores.row(page, "Wash the dishes").click();
        const sheet = page.getByRole("dialog");
        await sheet.getByRole("combobox", { name: l.responsible }).click();
        await page.getByRole("option", { name: "Bruna Souza" }).click();
        await sheet.getByRole("button", { name: l.save, exact: true }).click();
        await expect(sheet.getByText(l.summary, { exact: true })).toBeInViewport({ ratio: 1 });
        await expect(sheet.getByText(l.restricted, { exact: true })).toBeVisible();
      });
    });
  }
}
