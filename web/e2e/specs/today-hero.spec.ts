import type { Page } from "@playwright/test";
import type { DayPlan } from "../../src/domains/dayplan/api/api";
import { test, expect } from "../fixtures";
import { signedInHandlers } from "../mocks/handlers/signedIn";
import { RESIDENT_EMAIL, signedInResident } from "../mocks/sampleHome";
import { seedSession } from "../mocks/session";
import { launchApp, visit } from "../pages/launch";
import { shell } from "../pages/shell";

// What this covers: Today's hero card (the other tabs have none), in both locales. It asks nothing: it says "N de M feitas"
// with the progress bar and the line of the plan, and it holds its figure for the days with no Tasks (a rest day, a day with
// nothing proposed, before the plan runs) and for the rescue day. The card never reads "0 de 0", and the app opens on Today
// with no dialog and no chip. The tier chip and the microphone are in the header's tools, not the card.

const LOCALES = [
  {
    locale: "pt-BR",
    label: "Seu dia",
    progress: (done: number, total: number) => `${done} de ${total} ${total === 1 ? "feita" : "feitas"}`,
    line: "Plano das 7:00, até o limite da sua energia.",
    rescue: "Hoje é dia de resgate: uma tarefa só.",
    rest: ["Dia de descanso", "Nenhuma tarefa para você hoje."],
    nothing: ["Nada proposto", "O plano das 7:00 não propôs nada."],
    before: ["Plano às 7:00", "Até lá, o dia está livre."],
    withoutYou: {
      hero: ["Nada proposto", "O próximo plano já conta com você."],
      title: "O plano de hoje saiu sem você",
      text: "Você entra no próximo. Se quiser começar hoje, pegue algo em Ainda por fazer.",
      take: /^Pegar /,
      rest: /descanso/i,
    },
    chip: /^Nível /,
    energy: /^Energia: /,
  },
  {
    locale: "en-US",
    label: "Your day",
    progress: (done: number, total: number) => `${done} of ${total} done`,
    line: "The 7:00 AM plan, up to the limit of your Energy.",
    rescue: "Today is a rescue day: one Task only.",
    rest: ["Rest day", "No Tasks for you today."],
    nothing: ["Nothing proposed", "The 7:00 AM plan proposed nothing."],
    before: ["Plan at 7:00 AM", "Until then, the day is free."],
    withoutYou: {
      hero: ["Nothing proposed", "The next plan includes you."],
      title: "Today's plan was made without you",
      text: "You are in the next one. To start today, take something from Still to do.",
      take: /^Take /,
      rest: /rest day/i,
    },
    chip: /^Tier /,
    energy: /^Energy: /,
  },
] as const;

const OTHER_PATHS = ["/chores", "/home", "/me"] as const;

for (const l of LOCALES) {
  test.describe(l.locale, () => {
    test.use({ locale: l.locale, viewport: { width: 390, height: 844 }, fakeState: signedInResident() });

    test.beforeEach(async ({ page, fakeApi }) => {
      fakeApi.use(signedInHandlers);
      await seedSession(page, { email: RESIDENT_EMAIL });
    });

    const hero = (page: Page) => page.getByRole("region", { name: l.label });

    test("the card counts the open Tasks and the bar says so, with no chip and no question", async ({ page, baseURL }) => {
      await launchApp(page, baseURL!);
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(hero(page).getByText(l.progress(0, 2), { exact: true })).toBeVisible();
      await expect(hero(page).getByRole("progressbar", { name: l.label })).toHaveAttribute("aria-valuetext", l.progress(0, 2));
      await expect(hero(page).getByText(l.line, { exact: true })).toBeVisible();
      await expect(hero(page).getByRole("button", { name: l.energy })).toHaveCount(0);
      await expect(hero(page).getByRole("radio")).toHaveCount(0);
      await expect(shell.todayTools(page).getByRole("button", { name: l.chip })).toBeVisible();
    });

    for (const path of OTHER_PATHS) {
      test(`${path} has no hero card, only Today does`, async ({ page, baseURL }) => {
        await visit(page, new URL(path, baseURL!).toString());
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await expect(hero(page)).toHaveCount(0);
        await expect(shell.todayTools(page)).toHaveCount(0);
      });
    }

    test("counts the done Tasks against the done plus the open ones", async ({ page, baseURL, fakeApi }) => {
      const plan = fakeApi.state.dayPlan!;
      fakeApi.state.dayPlan = { ...plan, mine: plan.mine.slice(0, 1), doneToday: [{ id: "task-9", choreName: "Mop the floors", completedAt: "2030-01-15T12:00:00Z", with: [] }] };
      await launchApp(page, baseURL!);
      await expect(hero(page).getByText(l.progress(1, 2), { exact: true })).toBeVisible();
      await expect(hero(page).getByRole("progressbar")).toHaveAttribute("aria-valuenow", "1");
      await expect(hero(page).getByRole("progressbar")).toHaveAttribute("aria-valuemax", "2");
    });

    test("a rescue day says so in the line", async ({ page, baseURL, fakeApi }) => {
      const plan = fakeApi.state.dayPlan!;
      fakeApi.state.dayPlan = { ...plan, mine: [{ ...plan.mine[0]!, reason: "rescue_day", windowEnd: "2030-01-03" }] };
      await launchApp(page, baseURL!);
      await expect(hero(page).getByText(l.rescue, { exact: true })).toBeVisible();
      await expect(hero(page).getByText(l.line, { exact: true })).toHaveCount(0);
    });

    for (const width of [390, 320]) {
      test(`a Resident the run did not plan reads so and can take from the pool, at ${width}px`, async ({ page, baseURL, fakeApi }, testInfo) => {
        await page.setViewportSize({ width, height: 844 });
        fakeApi.state.dayPlan = { ...fakeApi.state.dayPlan!, mine: [], doneToday: [], energy: null, explanation: undefined };
        await launchApp(page, baseURL!);
        for (const words of l.withoutYou.hero) await expect(hero(page).getByText(words, { exact: true })).toBeVisible();
        await expect(hero(page).getByRole("progressbar")).toHaveCount(0);
        await expect(page.getByText(l.withoutYou.title, { exact: true })).toBeVisible();
        await expect(page.getByText(l.withoutYou.text, { exact: true })).toBeVisible();
        await expect(page.getByRole("button", { name: l.withoutYou.take }).first()).toBeVisible();
        await expect(page.getByRole("main")).not.toContainText(l.withoutYou.rest);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        await page.screenshot({ path: testInfo.outputPath(`without-you-${l.locale}-${width}.png`), fullPage: true });
      });
    }

    for (const [name, day, says] of <[string, Partial<DayPlan>, readonly [string, string]][]>[
      ["a rest day", { mine: [], energy: 0 }, l.rest],
      ["a day with nothing proposed", { mine: [], energy: 4 }, l.nothing],
      ["a day before the plan runs", { mine: [], others: [], pool: [], planned: false, energy: null }, l.before],
    ]) {
      test(`${name} says it, never 0 of 0`, async ({ page, baseURL, fakeApi }) => {
        // 06:00 in the Home, before its 7:00 plan time.
        await page.clock.setFixedTime("2030-01-15T06:00:00-03:00");
        fakeApi.state.dayPlan = { ...fakeApi.state.dayPlan!, ...day };
        await launchApp(page, baseURL!);
        await expect(hero(page).getByText(says[0], { exact: true })).toBeVisible();
        await expect(hero(page).getByText(says[1], { exact: true })).toBeVisible();
        await expect(hero(page).getByRole("progressbar")).toHaveCount(0);
        await expect(hero(page)).not.toContainText(/0 (de|of) 0/);
      });
    }
  });
}
