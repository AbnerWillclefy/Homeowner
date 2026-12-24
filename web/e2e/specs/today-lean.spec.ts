import { test, expect } from "../fixtures";
import { signedInHandlers } from "../mocks/handlers/signedIn";
import { RESIDENT_EMAIL, signedInResident, withExplanation } from "../mocks/sampleHome";
import { seedSession } from "../mocks/session";
import { launchApp } from "../pages/launch";

// What this covers: the lean Today. Under its page header (the logo, with the hidden "Hoje" h1, and the tier chip and mic at its end, then the hero card) it goes straight to the
// Tasks: the day's explanation is not a line on Today any more (the Task's Sheet tells it), and nothing is shown before planning or on a rejected
// run. The greeting, the Energy chip and the Check-in are gone. Today holds at 320px. Each test runs in pt-BR.

const LOCALES = [
  {
    locale: "pt-BR",
    headline: "Um dia leve para você",
    detail: "Duas tarefas pequenas, o resto pode esperar.",
    mine: "Hoje",
    gone: [/Bom dia|Boa tarde|Boa noite/, "Como está a sua energia hoje?", "Mudar", /^Energia: /, "Aceitar", "Enquanto isso"],
  },
] as const;

for (const l of LOCALES) {
  test.describe(l.locale, () => {
    test.use({ locale: l.locale, viewport: { width: 390, height: 844 }, fakeState: withExplanation(signedInResident(), "llm") });

    test.beforeEach(async ({ page, fakeApi }) => {
      fakeApi.use(signedInHandlers);
      await seedSession(page, { email: RESIDENT_EMAIL });
    });

    test("the title comes first, then the Tasks, with no summary line between", async ({ page, baseURL }) => {
      await launchApp(page, baseURL!);
      const task = page.getByText("Wash the dishes", { exact: true });
      await expect(task).toBeVisible();
      const heading = await page.getByRole("heading", { level: 1, name: new RegExp(l.mine) }).boundingBox();
      expect(heading!.y).toBeLessThan((await task.boundingBox())!.y);
      await expect(page.getByText(l.headline)).toHaveCount(0);
      await expect(page.getByText(l.detail, { exact: true })).toHaveCount(0);
    });

    test("a Task card is lean: Category, Chore, Effort and a one-line why, with its buttons and no facts list", async ({ page, baseURL }) => {
      await launchApp(page, baseURL!);
      const card = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Wash the dishes" }) });
      await expect(card.getByText("Cozinha", { exact: true })).toBeVisible();
      await expect(card.getByText("Esforço: Leve", { exact: true })).toBeAttached();
      // The why is clamped to one line; the facts (Importance, who) live in the Sheet.
      await expect(card.locator(".line-clamp-1")).toHaveCount(1);
      await expect(card.getByRole("button", { name: "Recusar Wash the dishes" })).toBeVisible();
      await expect(card.getByRole("list")).toHaveCount(0);
    });

    test("the greeting, the Energy chip, the Check-in question and Aceitar are gone", async ({ page, baseURL }) => {
      await launchApp(page, baseURL!);
      await expect(page.getByText("Wash the dishes", { exact: true })).toBeVisible();
      for (const text of l.gone) await expect(page.getByText(text)).toHaveCount(0);
      await expect(page.getByRole("dialog")).toHaveCount(0);
    });

    test.describe("before planning", () => {
      test.use({ fakeState: (() => { const s = signedInResident(); delete s.dayPlan; return s; })() });

      test("shows the title with no count and no summary", async ({ page, baseURL }) => {
        await launchApp(page, baseURL!);
        await expect(page.getByRole("heading", { level: 1, name: l.mine, exact: true })).toBeVisible();
        await expect(page.getByText(l.headline)).toHaveCount(0);
      });
    });

    test("a rescue Task's Sheet tells its own sentence, not the day's detail line, and keeps the source", async ({ page, baseURL, fakeApi }) => {
      const plan = fakeApi.state.dayPlan!;
      fakeApi.state.dayPlan = { ...plan, mine: [{ ...plan.mine[0]!, reason: "rescue_day", windowEnd: "2030-01-03" }] };
      await launchApp(page, baseURL!);
      await page.getByRole("button", { name: "Wash the dishes", exact: true }).click();
      const sheet = page.getByRole("dialog", { name: "Wash the dishes" });
      await expect(sheet.getByText(/Faz 12 dias/)).toBeVisible();
      await expect(sheet.getByText("Escrito pelo assistente", { exact: true })).toBeVisible();
      await expect(sheet.getByText(l.detail, { exact: true })).toHaveCount(0);
    });

    // The same Sheet of an ordinary Task keeps the line, so the test above fails if the rescue guard goes.
    test("an ordinary Task's Sheet keeps the day's detail line", async ({ page, baseURL }) => {
      await launchApp(page, baseURL!);
      await page.getByRole("button", { name: "Wash the dishes", exact: true }).click();
      await expect(page.getByRole("dialog", { name: "Wash the dishes" }).getByText(l.detail, { exact: true })).toBeVisible();
    });

    test.describe("rejected run", () => {
      test.use({
        fakeState: (() => {
          const s = signedInResident();
          s.dayPlan = { ...s.dayPlan!, planned: false, rejected: true, mine: [], others: [], pool: [] };
          return s;
        })(),
      });

      test("shows the title and no summary", async ({ page, baseURL }) => {
        await launchApp(page, baseURL!);
        await expect(page.getByRole("heading", { level: 1, name: l.mine, exact: true })).toBeVisible();
        await expect(page.getByText(l.headline)).toHaveCount(0);
      });
    });

    test.describe("320px", () => {
      test.use({ viewport: { width: 320, height: 640 } });

      test("holds without scrolling sideways", async ({ page, baseURL }) => {
        await launchApp(page, baseURL!);
        await expect(page.getByText("Wash the dishes", { exact: true })).toBeVisible();
        const overflows = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
        expect(overflows).toBe(false);
      });
    });
  });
}
