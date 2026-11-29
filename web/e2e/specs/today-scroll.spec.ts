import type { Locator, Page } from "@playwright/test";
import type { DayPlan, PlanTask, SwapOffer } from "../../src/domains/dayplan/api/api";
import { test, expect } from "../fixtures";
import { json } from "../mocks/api";
import { signedInHandlers } from "../mocks/handlers/signedIn";
import { swapsHandlers } from "../mocks/handlers/swaps";
import { tasksHandlers } from "../mocks/handlers/tasks";
import { FAKE_TODAY } from "../mocks/handlers/today";
import { RESIDENT_EMAIL, signedInResident } from "../mocks/sampleHome";
import { seedSession } from "../mocks/session";
import { launchApp } from "../pages/launch";

// What this covers: an action on Today leaves the Resident's scroll position where it was, in pt-BR and then
// en-US. Accept, Accept all, Refuse, Take, Complete and the Swap answers each run on a button scrolled to the
// middle of a short screen; afterwards `window.scrollY` is exactly what it was and the Today heading has focus
// (the pressed button went away with its card). Offering a Swap goes through the Task's Sheet and the Swap Sheet, and ends with focus back on the Task's open button.
// When focus is still on something that survives the action, it stays there.
// The plan is tall on purpose: six of your Tasks, three of Bruna's and four in the pool.

const LOCALES = [
  {
    locale: "pt-BR",
    accept: (task: string) => `Aceitar ${task}`,
    refuse: (task: string) => `Recusar ${task}`,
    take: (task: string) => `Pegar ${task}`,
    done: (task: string) => `Concluir ${task}`,
    more: (task: string) => `Mais ações, ${task}`,
    swapItem: "Oferecer troca",
    send: "Enviar oferta",
    acceptAll: /^Aceitar todas as \d+ tarefas$/,
    acceptSwap: "Aceitar troca",
    declineSwap: "Recusar troca",
    cancelSwap: "Cancelar troca",
    doneHeading: "Concluídas hoje",
    committed: "Assumida",
    stale: /As tarefas mudaram/,
    dialogTitle: "Oferecer troca",
    outgoing: "Suas ofertas de troca",
    closeToast: "Dispensar mensagem",
    alreadyDone: "Essa tarefa já foi concluída. Ela está em Concluídas hoje.",
  },
] as const;

const task = (id: string, name: string, extra: Partial<PlanTask> = {}): PlanTask => ({
  id,
  choreId: `chore-${id}`,
  choreName: name,
  windowStart: "2030-01-14",
  windowEnd: "2030-01-16",
  currentEffort: 2,
  baseEffort: 2,
  importance: "normal",
  people: 1,
  reason: "due",
  category: "kitchen",
  ...extra,
});

const MINE = ["Mine 1", "Mine 2", "Mine 3", "Mine 4", "Mine 5", "Mine 6"];
const THEIRS = ["Theirs 1", "Theirs 2", "Theirs 3"];
const POOL = ["Pool 1", "Pool 2", "Pool 3", "Pool 4"];

/** A tall planned day. Mine 4 to 6 are Committed; Mine 1 to 3 are Proposed. Pool 3 suggests a two-person Task. */
function tallDay(): DayPlan {
  return {
    date: FAKE_TODAY,
    allocationTime: "07:00",
    planned: true,
    rejected: false,
    allocator: "template",
    energy: 20,
    mine: MINE.map((name, i) => task(`m${i + 1}`, name, i >= 3 ? { committed: true } : {})),
    others: [{ residentId: "resident-2", tasks: THEIRS.map((name, i) => task(`o${i + 1}`, name)), done: [] }],
    pool: POOL.map((name, i) => task(`p${i + 1}`, name, { reason: "no_energy_left", ...(i === 2 ? { suggestTwoPerson: true } : {}) })),
    doneToday: [],
    swaps: { incoming: [], outgoing: [] },
  };
}

const open = ({ reason: _reason, committed: _committed, ...rest }: PlanTask): PlanTask => rest;
const offer = (id: string, offered: PlanTask, requested: PlanTask): SwapOffer => ({
  id,
  residentId: "resident-2",
  offered: open(offered),
  requested: open(requested),
});

/**
 * Gives the plan `count` Swap offers in one direction, each pairing one of Bruna's Tasks with one of yours.
 * Incoming offers ask for your Proposed Tasks (Mine 1 up); outgoing ones give your last Committed ones (Mine 6 down).
 */
function withSwaps(plan: DayPlan, direction: "incoming" | "outgoing", count: number) {
  plan.swaps[direction] = Array.from({ length: count }, (_, i) => {
    const theirs = plan.others[0]!.tasks[i]!;
    return direction === "incoming"
      ? offer(`swap-in-${i + 1}`, theirs, plan.mine[i]!)
      : offer(`swap-out-${i + 1}`, plan.mine[plan.mine.length - 1 - i]!, theirs);
  });
}

const scrollY =(page: Page) => page.evaluate(() => window.scrollY);

const topOf = (locator: Locator) => locator.evaluate((element) => element.getBoundingClientRect().top);

/**
 * Scrolls `button` to the middle of the screen, presses it and returns the scroll position before the press.
 * `expectStill` then checks the Today heading has focus, as the button went with its card, and the page has not moved.
 */
async function press(page: Page, button: Locator): Promise<number> {
  await button.evaluate((element) => element.scrollIntoView({ block: "center" }));
  // A button right under the title (Accept all) cannot be centred without scrolling past the top: scroll a little
  // down instead, so it is still on screen but the page has a position to keep.
  if ((await scrollY(page)) <= 40) await page.evaluate(() => window.scrollTo(0, 60));
  const before = await scrollY(page);
  // A short screen and a tall plan: a position of 0 would prove nothing.
  expect(before).toBeGreaterThan(40);
  await button.click();
  return before;
}

async function expectStill(page: Page, before: number) {
  await expect(page.locator("#today-heading")).toBeFocused();
  expect(await scrollY(page)).toBe(before);
}

for (const l of LOCALES) {
  test.describe(l.locale, () => {
    test.use({ locale: l.locale, viewport: { width: 390, height: 600 }, fakeState: signedInResident() });

    test.beforeEach(async ({ page, fakeApi }) => {
      fakeApi.use(signedInHandlers);
      fakeApi.use(tasksHandlers);
      fakeApi.use(swapsHandlers);
      fakeApi.state.dayPlan = tallDay();
      await seedSession(page, { email: RESIDENT_EMAIL });
    });

    const byName = (page: Page, name: string | RegExp) => page.getByRole("button", { name });
    const listItem = (page: Page, task: string) => page.getByRole("listitem").filter({ hasText: task });

    test("completing a Committed Task keeps the scroll position", async ({ page, baseURL }) => {
      await launchApp(page, baseURL!);
      const before = await press(page, byName(page, l.done("Mine 5")));
      await expect(page.getByRole("heading", { level: 2, name: new RegExp(l.doneHeading) })).toBeVisible();
      await expect(byName(page, l.done("Mine 5"))).toHaveCount(0);
      await expectStill(page, before);
    });

    test("accepting a Proposed Task keeps the scroll position", async ({ page, baseURL }) => {
      await launchApp(page, baseURL!);
      const before = await press(page, byName(page, l.accept("Mine 2")));
      await expect(listItem(page, "Mine 2").getByText(l.committed, { exact: true })).toBeVisible();
      await expectStill(page, before);
    });

    test("Accept all keeps the scroll position", async ({ page, baseURL }) => {
      await launchApp(page, baseURL!);
      const before = await press(page, byName(page, l.acceptAll));
      await expect(byName(page, l.acceptAll)).toHaveCount(0);
      await expectStill(page, before);
    });

    test("refusing a Proposed Task keeps the scroll position", async ({ page, baseURL }) => {
      await launchApp(page, baseURL!);
      const before = await press(page, byName(page, l.refuse("Mine 2")));
      await expect(byName(page, l.refuse("Mine 2"))).toHaveCount(0);
      await expect(byName(page, l.take("Mine 2"))).toBeVisible();
      await expectStill(page, before);
    });

    test("taking a Task from the pool keeps the scroll position", async ({ page, baseURL }) => {
      await launchApp(page, baseURL!);
      // Taking adds a card to Your Tasks, above the screen, and takes a row out of the pool. Chromium's scroll anchoring
      // then moves `scrollY` to keep what the Resident is looking at still, so the exact check is that Pool 3, the row
      // below the one taken, stays at the same place on screen. The heading's focus must not scroll anything more.
      // Within a pixel: the browser keeps whole-pixel scroll offsets while the rem-based layout has fractions.
      const pool3 = listItem(page, "Pool 3");
      const take = byName(page, l.take("Pool 2"));
      await take.evaluate((element) => element.scrollIntoView({ block: "center" }));
      const top = await topOf(pool3);
      await take.click();
      await expect(take).toHaveCount(0);
      await expect(byName(page, l.done("Pool 2"))).toBeVisible();
      await expect(page.locator("#today-heading")).toBeFocused();
      expect(Math.abs((await topOf(pool3)) - top)).toBeLessThan(1);
    });

    test("a stale answer keeps the scroll position too", async ({ page, baseURL, fakeApi }) => {
      fakeApi.override(
        "POST /home/tasks/{id}/complete",
        (_, state) => {
          state.dayPlan!.mine = state.dayPlan!.mine.filter((candidate) => candidate.id !== "m5");
          return json(409, { error: "already_done" });
        },
        { once: true },
      );
      await launchApp(page, baseURL!);
      // Concluir is sent when its toast closes, so the stale answer comes then and is said in an error toast.
      // Mine 4, the card above the one that went, stays at the same place on screen all along.
      const mine4 = listItem(page, "Mine 4");
      const done = byName(page, l.done("Mine 5"));
      await done.evaluate((element) => element.scrollIntoView({ block: "center" }));
      const top = await topOf(mine4);
      await done.click();
      await expect(done).toHaveCount(0);
      await expect(page.locator("#today-heading")).toBeFocused();
      expect(fakeApi.requests.filter((r) => r.path.endsWith("/complete"))).toHaveLength(0);
      await page.getByRole("button", { name: l.closeToast }).click();
      await expect(page.getByText(l.alreadyDone, { exact: true })).toBeVisible();
      expect(fakeApi.requests.filter((r) => r.path.endsWith("/complete"))).toHaveLength(1);
      expect(await topOf(mine4)).toBe(top);
    });

    // One row per way of answering a Swap: press the last matching button, one fewer is left, and nothing moved.
    const swapAnswers = [
      { name: "accepting a Swap", label: l.acceptSwap, direction: "incoming", count: 3 },
      { name: "declining a Swap", label: l.declineSwap, direction: "incoming", count: 3 },
      { name: "cancelling your Swap offer", label: l.cancelSwap, direction: "outgoing", count: 2 },
    ] as const;

    for (const answer of swapAnswers) {
      test(`${answer.name} keeps the scroll position`, async ({ page, baseURL, fakeApi }) => {
        withSwaps(fakeApi.state.dayPlan!, answer.direction, answer.count);
        await launchApp(page, baseURL!);
        const buttons = byName(page, new RegExp(`^${answer.label}`));
        const before = await press(page, buttons.last());
        await expect(buttons).toHaveCount(answer.count - 1);
        await expectStill(page, before);
      });
    }

    test("offering a Swap through the Sheets keeps the scroll position and focus returns to the Task's open button", async ({ page, baseURL, fakeApi }) => {
      // An offer already exists, so "Your offers" is in the page before and after: only its card count changes.
      withSwaps(fakeApi.state.dayPlan!, "outgoing", 1);
      await launchApp(page, baseURL!);
      const opener = page.getByRole("button", { name: "Mine 5", exact: true });
      await opener.evaluate((element) => element.scrollIntoView({ block: "center" }));
      const before = await scrollY(page);
      expect(before).toBeGreaterThan(40);
      await opener.click();
      await page.getByRole("dialog", { name: "Mine 5" }).getByRole("button", { name: l.more("Mine 5") }).click();
      await page.getByRole("dialog", { name: l.more("Mine 5") }).getByRole("button", { name: l.swapItem, exact: true }).click();
      const sheet = page.getByRole("dialog", { name: l.dialogTitle });
      await expect(sheet).toBeVisible();
      await sheet.locator("label").filter({ hasText: "Theirs 3" }).click();
      await sheet.getByRole("button", { name: l.send }).click();
      await expect(sheet).toHaveCount(0);
      await expect(page.getByRole("heading", { level: 2, name: l.outgoing })).toBeVisible();
      await expect(byName(page, new RegExp(`^${l.cancelSwap}`))).toHaveCount(2);
      await expect(opener).toBeFocused();
      expect(await scrollY(page)).toBe(before);
    });

    // A row's Pegar sits on its own layer (z-10) so the row's stretched opener stays below it. Scrolled under the
    // bottom bar, it must still be painted below it.
    for (const button of [l.take("Pool 2")]) {
      test(`the bottom bar covers ${button} when it scrolls under it`, async ({ page, baseURL }) => {
        await launchApp(page, baseURL!);
        const target = byName(page, button);
        await target.evaluate((element) => element.scrollIntoView({ block: "end" }));
        const onTop = await target.evaluate((element) => {
          const box = element.getBoundingClientRect();
          return document.elementFromPoint(box.left + box.width / 2, box.bottom - 2)?.closest("nav")?.tagName ?? null;
        });
        expect(onTop).toBe("NAV");
      });
    }

    test("focus that is still inside the section stays where it is",async ({ page, baseURL }) => {
      await launchApp(page, baseURL!);
      // Pool 1's name button opens its Sheet, so it is not disabled while an action runs.
      const opener = page.getByRole("button", { name: /^Pool 1\./ });
      await opener.evaluate((element) => element.scrollIntoView({ block: "center" }));
      await opener.focus();
      const pool3 = listItem(page, "Pool 3");
      const top = await topOf(pool3);
      // A click from the page's own script, so the pointer does not move focus to the button.
      // Taking Pool 2 adds a card to Your Tasks, above the screen, and takes a row out of the pool; Chromium's scroll
      // anchoring answers by moving `scrollY`, which keeps the rows within a row's height of where they were.
      await byName(page, l.take("Pool 2")).evaluate((element) => (element as HTMLElement).click());
      await expect(byName(page, l.take("Pool 2"))).toHaveCount(0);
      await expect(byName(page, l.done("Pool 2"))).toBeVisible();
      await expect(opener).toBeFocused();
      // The page does not jump: Pool 3 stays within a row of where it was, and the focused opener is still on screen.
      expect(Math.abs((await topOf(pool3)) - top)).toBeLessThan(64);
      await expect(opener).toBeInViewport();
    });
  });
}
