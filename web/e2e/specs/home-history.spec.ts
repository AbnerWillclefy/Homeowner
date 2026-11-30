import type { Page } from "@playwright/test";
import { test, expect } from "../fixtures";
import { json } from "../mocks/api";
import { residentsHandlers } from "../mocks/handlers/residents";
import { signedInHandlers } from "../mocks/handlers/signedIn";
import { hold } from "../mocks/hold";
import { RESIDENT_EMAIL, signedInResident } from "../mocks/sampleHome";
import { seedSession } from "../mocks/session";
import { launchApp } from "../pages/launch";

// What this covers, in pt-BR and English: the "Histórico" row on Lar and the Sheet it opens. The first page shows
// without blocking Lar and the older ones load as the end is reached (three entries to a page, so one day spans two
// pages and still makes one group); the days are headed Today, Yesterday, then dated, with the year when it is not
// this one; each entry names its Category, time and Residents ("who did it left" when nobody is named); the Resident,
// Category and Chore filters alone and together, the filtered-empty state and "Limpar filtros"; only editable entries
// carry a chevron and are buttons (home-history-edit.spec.ts covers what they open); the end caption, the empty history, and a failed first and later page.

const LOCALES = [
  {
    locale: "pt-BR",
    home: "Lar",
    title: "Histórico",
    all: "Todos",
    residents: "Moradores",
    categories: "Categorias",
    allChores: "Todos os afazeres",
    choreLabel: "Afazer",
    today: "Hoje",
    yesterday: "Ontem",
    days: ["Hoje", "Ontem", "domingo, 13 de janeiro", "sábado, 1 de dezembro de 2029"],
    dishes: "Cozinha · 9:15 · resident",
    mop: "Pisos · 8:00 · Bruna Souza e resident",
    unnamed: "Lixo · 7:00 · Quem fez saiu do lar",
    kitchen: "Cozinha",
    trash: "Take out the trash",
    end: "Fim do histórico",
    noResults: "Nenhuma conclusão com esses filtros",
    clear: "Limpar filtros",
    empty: "Nada concluído ainda",
    error: "Algo deu errado ao carregar o histórico. Tente novamente em instantes.",
    errorMore: "Não deu para carregar as mais antigas.",
    retry: "Tentar novamente",
  },
  {
    locale: "en-US",
    home: "Home",
    title: "History",
    all: "All",
    residents: "Residents",
    categories: "Categories",
    allChores: "All Chores",
    choreLabel: "Chore",
    today: "Today",
    yesterday: "Yesterday",
    days: ["Today", "Yesterday", "Sunday, January 13", "Saturday, December 1, 2029"],
    dishes: "Kitchen · 9:15 AM · resident",
    mop: "Floors · 8:00 AM · Bruna Souza and resident",
    unnamed: "Trash · 7:00 AM · Whoever did it left the Home",
    kitchen: "Kitchen",
    trash: "Take out the trash",
    end: "End of the history",
    noResults: "No Completions with these filters",
    clear: "Clear filters",
    empty: "Nothing done yet",
    error: "Something went wrong loading the history. Try again in a moment.",
    errorMore: "The older ones did not load.",
    retry: "Try again",
  },
] as const;

// Six Completions, three to a page. 2030-01-15 is today in the Home's zone (UTC-3); the 14th spans the two pages.
const withHistory = () => {
  const state = signedInResident();
  state.historyPageSize = 3;
  state.residents![0]!.completions = [
    { id: "a1", choreName: "Wash the dishes", category: "kitchen", completedAt: "2030-01-15T12:15:00Z" },
    { id: "a2", choreName: "Take out the trash", category: "trash", completedAt: "2030-01-14T22:40:00Z" },
  ];
  state.residents![1]!.completions = [
    { id: "b1", choreName: "Mop the floors", category: "floors", completedAt: "2030-01-15T11:00:00Z", with: [{ id: "resident-1", name: "resident" }] },
    { id: "b2", choreName: "Wash the dishes", category: "kitchen", completedAt: "2030-01-14T12:00:00Z" },
    // Beyond the 30 days: shown, but not editable.
    { id: "b3", choreName: "Take out the trash", category: "trash", completedAt: "2029-12-01T15:00:00Z" },
  ];
  state.leftCompletions = [{ id: "l1", choreName: "Take out the trash", category: "trash", completedAt: "2030-01-13T10:00:00Z" }];
  return state;
};

const nav = (page: Page, name: string) => page.getByRole("navigation").getByRole("link", { name, exact: true });
const historyReads = (requests: { method: string; path: string }[]) => requests.filter((r) => r.method === "GET" && r.path.startsWith("/home/completions"));

for (const l of LOCALES) {
  test.describe(l.locale, () => {
    test.use({ locale: l.locale, viewport: { width: 390, height: 844 }, fakeState: withHistory() });

    test.beforeEach(async ({ page, fakeApi }) => {
      fakeApi.use(signedInHandlers);
      await seedSession(page, { email: RESIDENT_EMAIL });
    });

    async function openHistory(page: Page, baseURL: string | undefined) {
      await launchApp(page, baseURL!);
      await nav(page, l.home).click();
      await page.getByRole("button", { name: new RegExp(`^${l.title}`) }).click();
      const sheet = page.getByRole("dialog", { name: l.title });
      await expect(sheet).toBeVisible();
      return sheet;
    }
    const rows = (sheet: ReturnType<Page["getByRole"]>) => sheet.getByRole("listitem");
    const chip = (sheet: ReturnType<Page["getByRole"]>, name: string | RegExp) => sheet.getByRole("group").getByRole("button", { name });
    const allOf = (sheet: ReturnType<Page["getByRole"]>, group: string) => sheet.getByRole("group", { name: group }).getByRole("button", { name: /^(All|Todos|Todas)$/ });

    test("opens from Lar, groups the entries under their days newest first, and loads the older page", async ({ page, baseURL, fakeApi }) => {
      const sheet = await openHistory(page, baseURL);
      await expect(sheet.locator("section h2")).toHaveText([...l.days]);
      await expect(rows(sheet)).toHaveCount(6);
      await expect(rows(sheet).nth(0)).toContainText("Wash the dishes");
      await expect(rows(sheet).nth(0)).toContainText(l.dishes);
      await expect(rows(sheet).nth(1)).toContainText(l.mop);
      // The 14th is one group with its two entries, one from each page.
      const yesterday = sheet.getByRole("region", { name: l.yesterday });
      await expect(rows(yesterday)).toHaveCount(2);
      expect(historyReads(fakeApi.requests).length).toBeGreaterThanOrEqual(2);
      await expect(sheet.getByText(l.end)).toBeVisible();
    });

    test("names Residents, says an unnamed entry's text, and gives a chevron and a button only to editable entries", async ({ page, baseURL }) => {
      const sheet = await openHistory(page, baseURL);
      await expect(sheet.getByText(l.end)).toBeVisible();
      await expect(rows(sheet).filter({ hasText: l.unnamed })).toHaveCount(1);
      const chevron = "svg.lucide-chevron-right";
      await expect(sheet.locator(`li:has(${chevron})`)).toHaveCount(5);
      const old = rows(sheet).filter({ hasText: l.trash }).last();
      await expect(old.locator(chevron)).toHaveCount(0);
      await expect(old.getByRole("button")).toHaveCount(0);
      await expect(sheet.locator(`li:has(${chevron}) button`)).toHaveCount(5);
      await expect(rows(sheet).getByRole("link")).toHaveCount(0);
    });

    test("filters by Resident, Category and Chore, alone and together, and clears them", async ({ page, baseURL }) => {
      const sheet = await openHistory(page, baseURL);
      await expect(rows(sheet)).toHaveCount(6);

      await chip(sheet, /Bruna/).click();
      await expect(chip(sheet, /Bruna/)).toHaveAttribute("aria-pressed", "true");
      await expect(rows(sheet)).toHaveCount(3);
      await chip(sheet, /Bruna/).click();
      await expect(rows(sheet)).toHaveCount(6);

      await chip(sheet, l.kitchen).click();
      await expect(rows(sheet)).toHaveCount(2);

      // Together: Bruna in Kitchen is her one dishes entry.
      await chip(sheet, /Bruna/).click();
      await expect(rows(sheet)).toHaveCount(1);
      await expect(rows(sheet).first()).toContainText("Wash the dishes");

      await allOf(sheet, l.categories).click();
      await allOf(sheet, l.residents).click();
      await expect(rows(sheet)).toHaveCount(6);

      await sheet.getByRole("combobox", { name: l.choreLabel }).click();
      await page.getByRole("option", { name: l.trash }).click();
      await expect(rows(sheet)).toHaveCount(3);
      await expect(rows(sheet).filter({ hasText: "Wash the dishes" })).toHaveCount(0);
    });

    test("a filter with no match says so, and Limpar filtros brings everything back", async ({ page, baseURL }) => {
      const sheet = await openHistory(page, baseURL);
      await expect(rows(sheet)).toHaveCount(6);
      await chip(sheet, /Bruna/).click();
      await sheet.getByRole("combobox", { name: l.choreLabel }).click();
      await page.getByRole("option", { name: l.trash }).click();
      await expect(rows(sheet)).toHaveCount(1);
      await chip(sheet, l.kitchen).click();
      await expect(sheet.getByText(l.noResults)).toBeVisible();
      await expect(rows(sheet)).toHaveCount(0);
      await sheet.getByRole("button", { name: l.clear }).click();
      await expect(rows(sheet)).toHaveCount(6);
      await expect(allOf(sheet, l.residents)).toHaveAttribute("aria-pressed", "true");
      await expect(sheet.getByRole("combobox", { name: l.choreLabel })).toContainText(l.allChores);
    });

    test("filters start empty each time the Sheet opens", async ({ page, baseURL }) => {
      const sheet = await openHistory(page, baseURL);
      await chip(sheet, /Bruna/).click();
      await expect(rows(sheet)).toHaveCount(3);
      await page.keyboard.press("Escape");
      await expect(sheet).toBeHidden();
      await page.getByRole("button", { name: new RegExp(`^${l.title}`) }).click();
      await expect(allOf(page.getByRole("dialog"), l.residents)).toHaveAttribute("aria-pressed", "true");
    });

    test("does not hold Lar back while the history loads, and shows rows' skeleton in the Sheet", async ({ page, baseURL }) => {
      const held = hold(page, /\/home\/completions/);
      await launchApp(page, baseURL!);
      await nav(page, l.home).click();
      await expect(page.getByRole("button", { name: new RegExp(`^${l.title}`) })).toBeVisible();
      await page.getByRole("button", { name: new RegExp(`^${l.title}`) }).click();
      await expect(page.getByRole("dialog").getByRole("status")).toBeVisible();
      held.release();
      await expect(page.getByRole("dialog").getByRole("listitem")).toHaveCount(6);
    });

    test("an empty history says so", async ({ page, baseURL, fakeApi }) => {
      fakeApi.override("GET /home/completions", json(200, { date: "2030-01-15", entries: [], next: null }));
      const sheet = await openHistory(page, baseURL);
      await expect(sheet.getByText(l.empty)).toBeVisible();
      await expect(sheet.getByText(l.end)).toHaveCount(0);
    });

    test("a failed first page shows an alert and Retry inside the Sheet, and Retry recovers", async ({ page, baseURL, fakeApi }) => {
      fakeApi.override("GET /home/completions", json(500, { error: "internal error" }));
      const sheet = await openHistory(page, baseURL);
      await expect(sheet.getByRole("alert").filter({ hasText: l.error })).toBeVisible();
      fakeApi.use(residentsHandlers);
      await sheet.getByRole("button", { name: l.retry }).click();
      await expect(rows(sheet)).toHaveCount(6);
    });

    test("a failed later page keeps the loaded entries and offers its own Retry", async ({ page, baseURL }) => {
      let failing = true;
      await page.route(/before=/, (route) => (failing ? route.fulfill({ status: 500, contentType: "application/json", body: "{}" }) : route.fallback()));
      const sheet = await openHistory(page, baseURL);
      await expect(sheet.getByText(l.errorMore)).toBeVisible();
      await expect(rows(sheet)).toHaveCount(3);
      failing = false;
      await sheet.getByRole("button", { name: l.retry }).click();
      await expect(rows(sheet)).toHaveCount(6);
      await expect(sheet.getByText(l.end)).toBeVisible();
    });
  });
}
