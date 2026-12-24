import type { DayPlan } from "../../src/domains/dayplan/api/api";
import type { Page } from "@playwright/test";
import { test, expect } from "../fixtures";
import type { FakeApi } from "../mocks/api";
import { json } from "../mocks/api";
import { hold } from "../mocks/hold";
import { catalogHandlers } from "../mocks/handlers/catalog";
import { choresHandlers } from "../mocks/handlers/chores";
import { homeHandlers } from "../mocks/handlers/home";
import { onboardingHandlers } from "../mocks/handlers/onboarding";
import { residentsHandlers } from "../mocks/handlers/residents";
import { FAKE_TODAY, todayHandlers } from "../mocks/handlers/today";
import { seedSession } from "../mocks/session";
import { launchApp } from "../pages/launch";
import { onboarding, JOINER, type Day, type Level } from "../pages/onboarding";
import { signedInResident } from "../mocks/sampleHome";
import { shell } from "../pages/shell";

// What this covers: a signed-in User with no Home, from the first onboarding screen to Today, in five screens
// (Home, Baseline, Restrictions, Preferences, finish), each one question counted "Step n of 5". The server also has
// an `install` step, but the app shows it on the finish screen, only on iOS in a browser tab, so it is not covered
// here: the finish screen on this device is the reminders alone, and it sends the one step `reminders`. A User who
// joined by Invite has a Home already, so skips the Home screen and counts "of 4".

// The levels and the points they save (src/domains/profile/logic/baselineLevels.ts).
const POINTS: Record<Level, number> = { Low: 4, Normal: 8, High: 14 };
const ALL_DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"] as const;

const WEEK_LEVELS: Record<Day, Level> = {
  Monday: "Normal",
  Tuesday: "Normal",
  Wednesday: "High",
  Thursday: "Low",
  Friday: "Normal",
  Saturday: "High",
  Sunday: "Low",
};

const HOME = { name: "Nosso lar", allocationTime: "07:30" };
// The e2e browser's zone (playwright.config.ts timezoneId); the Home screen has no zone field and sends the device's.
const ZONE = "America/Sao_Paulo";

const bodiesOf = (api: FakeApi, method: string, path: string) =>
  api.requests.filter((request) => request.method === method && request.path === path).map((request) => request.body);

const onboardingSteps = (api: FakeApi) => bodiesOf(api, "PUT", "/me/onboarding");

test.beforeEach(async ({ page, baseURL, fakeApi }) => {
  fakeApi.use(onboardingHandlers);
  fakeApi.use(homeHandlers);
  fakeApi.use(todayHandlers);
  fakeApi.use(residentsHandlers);
  fakeApi.use(choresHandlers);
  await seedSession(page);
  await launchApp(page, baseURL!);
});

test("a new User walks the five screens with Continue and lands on Today", async ({ page, fakeApi }) => {
  // Signed in, no Home: sent to the Home step, whatever else is stored.
  await expect(page).toHaveURL(/\/welcome\/home$/);
  // The frame has one question per screen: no Back or Skip on the first, no Settings disclosure, no "of 3" sub-count.
  await expect(page.getByRole("button", { name: "Back", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Skip", exact: true })).toHaveCount(0);
  await expect(page.getByText("Settings", { exact: true })).toHaveCount(0);
  await expect(page.getByText(/of 3\b/)).toHaveCount(0);
  await expect(onboarding.allocationTime(page)).toHaveText("7:00 AM");
  await expect(page.getByText("in the São Paulo time zone", { exact: false })).toBeVisible();

  await onboarding.completeHome(page, HOME);

  // Creating the Home does not end onboarding: it stores `home` and the walk goes on to the Baseline. No Chores go with it.
  await expect(page).toHaveURL(/\/welcome\/baseline$/);
  await expect(onboarding.startChoiceDialog(page)).toHaveCount(0);
  expect(fakeApi.state.onboardingStored).toBe("home");
  expect(onboardingSteps(fakeApi)).toEqual([]);
  expect(bodiesOf(fakeApi, "POST", "/home")).toEqual([{ name: "Nosso lar", timezone: ZONE, allocationTime: "07:30" }]);
  expect(fakeApi.state.home).toEqual({ id: "home-1", name: "Nosso lar", timezone: ZONE, allocationTime: "07:30" });
  expect(fakeApi.state.chores).toEqual([]);

  // Nothing is preselected: Continue says so and does not leave the step or tell the server it is done.
  await onboarding.expectOnStep(page, "How much can you usually handle?", 2, 5);
  // Never back to the Home step: the Home exists now.
  await expect(page.getByRole("button", { name: "Back", exact: true })).toHaveCount(0);
  await expect(onboarding.baselineLevels(page).getByRole("radio", { checked: true })).toHaveCount(0);
  await onboarding.next(page);
  await expect(onboarding.incompleteBaselineAlert(page)).toBeVisible();
  await expect(page).toHaveURL(/\/welcome\/baseline$/);
  expect(onboardingSteps(fakeApi)).toEqual([]);

  // One pick for the week is one request carrying all seven days.
  await onboarding.pickLevel(page, "High");
  expect(bodiesOf(fakeApi, "PUT", "/me/baseline")).toEqual([Object.fromEntries(ALL_DAYS.map((day) => [day, POINTS.High]))]);
  expect(Object.values(fakeApi.state.profile.baseline)).toEqual([14, 14, 14, 14, 14, 14, 14]);
  await onboarding.next(page);
  await expect(page).toHaveURL(/\/welcome\/restrictions$/);
  expect(onboardingSteps(fakeApi)).toEqual([{ step: "baseline" }]);

  // "None, continue" until one is checked, then "Continue".
  await onboarding.expectOnStep(page, "Anything you cannot do?", 3, 5);
  await expect(page.getByRole("button", { name: "Continue", exact: true })).toHaveCount(0);
  await onboarding.toggleRestriction(page, "Heavy lifting");
  await expect(page.getByRole("button", { name: "None, continue", exact: true })).toHaveCount(0);
  await onboarding.next(page);
  await expect(page).toHaveURL(/\/welcome\/preferences$/);
  expect(fakeApi.requests.filter((r) => r.path.startsWith("/me/restrictions/")).map((r) => `${r.method} ${r.path}`)).toEqual(["PUT /me/restrictions/heavy_lifting"]);
  expect(fakeApi.state.profile.restrictions).toEqual(["heavy_lifting"]);

  // Chips cycle neutral, like, dislike; the summary line follows.
  await onboarding.expectOnStep(page, "What do you like taking care of?", 4, 5);
  await expect(page.getByText("Like: nothing yet. Dislike: nothing.", { exact: true })).toBeVisible();
  await onboarding.setPreference(page, "Kitchen", "Like");
  await expect(page.getByText("Like: Kitchen. Dislike: nothing.", { exact: true })).toBeVisible();
  await onboarding.setPreference(page, "Floors", "Dislike");
  await expect(page.getByText("Like: Kitchen. Dislike: Floors.", { exact: true })).toBeVisible();
  await expect(onboarding.chip(page, "Floors", "dislike")).toHaveAttribute("aria-pressed", "true");
  await onboarding.next(page);
  await expect(page).toHaveURL(/\/welcome\/finish$/);
  // Only the picks that are not Neutral were sent; Floors went through like first, then dislike.
  expect(fakeApi.requests.filter((r) => r.path.startsWith("/me/preferences/")).map((r) => [r.method, r.path, r.body])).toEqual([
    ["PUT", "/me/preferences/kitchen", { preference: "like" }],
    ["PUT", "/me/preferences/floors", { preference: "like" }],
    ["PUT", "/me/preferences/floors", { preference: "dislike" }],
  ]);
  expect(fakeApi.state.profile.preferences).toEqual({ kitchen: "like", floors: "dislike" });

  // Reminders is the last step: then Today, which says the Home has no Chores and holds the start choice back.
  await onboarding.completeReminders(page);
  await shell.expectOnToday(page);
  await expect(page.getByText("Your Home has no Chores yet")).toBeVisible();
  await expect(onboarding.startChoiceDialog(page)).toHaveCount(0);
  expect(onboardingSteps(fakeApi)).toEqual([{ step: "baseline" }, { step: "restrictions" }, { step: "preferences" }, { step: "reminders" }]);
  expect(fakeApi.state.onboardingStored).toBe("done");

  // A reload keeps the User in the app: the server says done, so there is no way back to onboarding.
  const readsBefore = bodiesOf(fakeApi, "GET", "/boot").length;
  await page.reload();
  await shell.expectOnToday(page);
  await expect(onboarding.startChoiceDialog(page)).toHaveCount(0);
  expect(bodiesOf(fakeApi, "GET", "/boot").length).toBeGreaterThan(readsBefore);
  expect(fakeApi.state.onboardingStored).toBe("done");
});

// The Home exists, so its form must not come back: a second create answers 409 and drops the typed name (#1337).
test("after creating the Home, its address lands on the Baseline", async ({ page, fakeApi }) => {
  await onboarding.completeHome(page, HOME);
  await expect(page).toHaveURL(/\/welcome\/baseline$/);

  await page.goto("/welcome/home");
  await expect(page).toHaveURL(/\/welcome\/baseline$/);
  await expect(onboarding.heading(page, "How much can you usually handle?")).toBeVisible();
  await expect(onboarding.heading(page, "Where do you live?")).toHaveCount(0);
  expect(bodiesOf(fakeApi, "POST", "/home")).toHaveLength(1);
});

// No page.goBack(): the entry behind the Home step is outside the app.
test("the Home step leaves no history entry to go back to", async ({ page }) => {
  await expect(page).toHaveURL(/\/welcome\/home$/);
  const before = await page.evaluate(() => history.length);
  await onboarding.completeHome(page, HOME);
  await expect(page).toHaveURL(/\/welcome\/baseline$/);
  expect(await page.evaluate(() => history.length)).toBe(before);
});

test("a week that varies is set day by day, and no level reads as checked", async ({ page, fakeApi }) => {
  await onboarding.completeHome(page, HOME);
  await expect(page).toHaveURL(/\/welcome\/baseline$/);
  await onboarding.pickLevel(page, "Normal");
  await onboarding.openDays(page);
  await onboarding.setBaseline(page, "Monday", "Low");
  // Mixed days check no level.
  await expect(onboarding.baselineLevels(page).getByRole("radio", { checked: true })).toHaveCount(0);
  expect(bodiesOf(fakeApi, "PUT", "/me/baseline").at(-1)).toEqual({ monday: POINTS.Low });
  await expect(page.getByText("Adjust it later in Me › Baseline, day by day.", { exact: true })).toBeVisible();

  // Picking a level again writes the week over, and the open days show it.
  await onboarding.pickLevel(page, "High");
  await expect(onboarding.baselineDay(page, "Monday").getByRole("radio", { name: "High", exact: true })).toBeChecked();
});

test("a refused Create Home shows a message, keeps what was entered, and the retry sends the same Home", async ({ page, fakeApi }) => {
  fakeApi.override("POST /home", json(500, { error: "internal error" }), { once: true });
  await onboarding.completeHome(page, HOME);

  await expect(onboarding.createFailedAlert(page)).toBeVisible();
  // Still on the first screen with what was typed, and the button works again.
  await expect(page).toHaveURL(/\/welcome\/home$/);
  await expect(onboarding.homeName(page)).toHaveValue("Nosso lar");
  await expect(onboarding.allocationTime(page)).toHaveText("7:30 AM");
  expect(fakeApi.state.home).toBeNull();
  expect(fakeApi.state.onboardingStored).toBeNull();

  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(page).toHaveURL(/\/welcome\/baseline$/);

  const sent = bodiesOf(fakeApi, "POST", "/home");
  expect(sent).toHaveLength(2);
  expect(sent[1]).toEqual(sent[0]);
  expect(sent[1]).toEqual({ name: "Nosso lar", timezone: ZONE, allocationTime: "07:30" });
  expect(fakeApi.state.home).not.toBeNull();
  expect(fakeApi.state.onboardingStored).toBe("home");
});

test("a Home name over the limit shows its field error and nothing is created", async ({ page, fakeApi }) => {
  await onboarding.homeName(page).fill("x".repeat(41));
  // Shown as it is typed, before Continue, which then sends nothing.
  await expect(page.getByText("The name can have up to 40 characters.", { exact: true })).toBeVisible();
  await onboarding.next(page);
  await expect(page).toHaveURL(/\/welcome\/home$/);
  expect(bodiesOf(fakeApi, "POST", "/home")).toEqual([]);
});

test("'I have an Invite' with a bad link shows the field error and keeps the walk on the first screen", async ({ page, fakeApi }) => {
  await onboarding.chooseJoin(page);
  await expect(onboarding.homeName(page)).toHaveCount(0);
  await expect(page.getByText("The link is good for 7 days and for one person only.", { exact: true })).toBeVisible();
  await onboarding.inviteLink(page).fill("not an invite");
  await onboarding.next(page);
  await expect(page.getByText("This is not an Invite link.", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/welcome\/home$/);
  expect(bodiesOf(fakeApi, "POST", "/home")).toEqual([]);
});

test.describe("a User whose server progress is past the Home step", () => {
  test.use({ fakeState: { onboardingStored: "preferences" } });

  test("creating the Home goes to the step the server kept, not back to the Baseline", async ({ page, fakeApi }) => {
    await expect(page).toHaveURL(/\/welcome\/home$/);
    await onboarding.completeHome(page, HOME);

    // The server's next step is `install`, which shares the finish screen with the reminders.
    await expect(page).toHaveURL(/\/welcome\/finish$/);
    await onboarding.expectOnStep(page, "A reminder in the morning?", 5, 5);
    expect(fakeApi.state.onboardingStored).toBe("preferences");
  });
});

test.describe("a User who joined by Invite", () => {
  // The Home came with the Invite (`joined`), so there is no Home screen: 4 screens.
  test.use({ fakeState: { ...signedInResident(), onboardingStored: "home", joined: true } });

  test("counts 4 screens and sends one request for the finish screen, which has a Skip", async ({ page, fakeApi }) => {
    await expect(page).toHaveURL(/\/welcome\/baseline$/);
    // The Home exists, so there is nothing to go back to, and the count has no Home screen.
    await expect(page.getByRole("button", { name: "Back", exact: true })).toHaveCount(0);
    await onboarding.completeBaseline(page, WEEK_LEVELS, JOINER);
    await onboarding.expectOnStep(page, "Anything you cannot do?", 2, 4);
    // Restrictions is not skippable: no Skip until the optional screens.
    await expect(page.getByRole("button", { name: "Skip", exact: true })).toHaveCount(0);
    // This resident already has a Restriction, so the button reads "Continue".
    await onboarding.next(page);
    await onboarding.expectOnStep(page, "What do you like taking care of?", 3, 4);

    // Skip is the same request as Continue, on the optional screens only.
    await onboarding.skip(page);
    await onboarding.expectOnStep(page, "A reminder in the morning?", 4, 4);
    await onboarding.skip(page);
    await expect(onboarding.startChoiceDialog(page)).toBeVisible();

    // One request for both the install and reminders steps: `reminders` moves the server past `install`.
    expect(onboardingSteps(fakeApi)).toEqual([{ step: "baseline" }, { step: "restrictions" }, { step: "preferences" }, { step: "reminders" }]);
    expect(fakeApi.state.onboardingStored).toBe("done");
  });
});

test.describe("a User who created the Home and reloads mid-walk", () => {
  // The server answers `baseline` for a creator too; only `joined: false` says there was a Home screen: 5 screens.
  test.use({ fakeState: { ...signedInResident(), onboardingStored: "restrictions" } });

  test("still counts 5 screens: Step 4 of 5 on the Preferences", async ({ page }) => {
    await expect(page).toHaveURL(/\/welcome\/preferences$/);
    await page.reload();
    await onboarding.expectOnStep(page, "What do you like taking care of?", 4, 5);
  });

  test("a second tap while the first pick is being saved still counts", async ({ page, fakeApi }) => {
    await expect(page).toHaveURL(/\/welcome\/preferences$/);
    const saving = hold(page, /\/me\/preferences\/floors$/);
    await onboarding.chip(page, "Floors", "neutral").click();
    await onboarding.chip(page, "Floors", "like").click();
    await expect(page.getByText("Like: Kitchen. Dislike: Floors.", { exact: true })).toBeVisible();

    saving.release();
    await expect.poll(() => fakeApi.state.profile.preferences.floors).toBe("dislike");
    await expect(onboarding.chip(page, "Floors", "dislike")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  });
});

// A pasted link joins on Continue: the Resident already chose "I have an Invite", so no dialog asks again.
for (const l of [
  {
    locale: "en-US",
    join: "I have an Invite",
    link: "Invite link",
    next: "Continue",
    retry: "Try again",
    heading: "Where do you live?",
    rating: "Rate the biggest Chores",
    done: "Done",
    baseline: "How much can you usually handle?",
    step: "Step 1 of 4",
    used: "This Invite was already used.",
    alreadyHere: "You already live in this Home. The Invite still works.",
    offline: "Could not reach the service, so you have not joined.",
    refused: "Something went wrong and you have not joined.",
  },
  {
    locale: "pt-BR",
    join: "Tenho um convite",
    link: "Link do convite",
    next: "Continuar",
    retry: "Tentar de novo",
    heading: "Onde você mora?",
    rating: "Avalie os afazeres mais pesados",
    done: "Concluir",
    baseline: "Quanto você costuma dar conta?",
    step: "Passo 1 de 4",
    used: "Este convite já foi usado.",
    alreadyHere: "Você já mora neste lar. O convite continua valendo.",
    offline: "Sem conexão, então você ainda não entrou.",
    refused: "Algo deu errado e você ainda não entrou.",
  },
] as const) {
  test.describe(`a pasted Invite link, ${l.locale}`, () => {
    test.use({ locale: l.locale, fakeState: { ...signedInResident(), home: null, onboardingStored: null } });

    const link = (page: Page) => page.getByLabel(l.link, { exact: true });
    const next = (page: Page) => page.getByRole("button", { name: l.next, exact: true });
    const accepts = (api: FakeApi) => bodiesOf(api, "POST", "/invites/abc123/accept");

    test.beforeEach(async ({ page, fakeApi }) => {
      fakeApi.on("GET /home/chores", (_, state) => json(200, { chores: state.chores }));
      fakeApi.on("GET /home/chores/settings", () => json(200, { residents: [{ you: true, chores: {} }] }));
      fakeApi.on("POST /invites/abc123/accept", (_, state) => {
        state.home = { id: "home-2", name: "", timezone: "America/Sao_Paulo", allocationTime: "07:00" };
        return json(200, state.home);
      });
      await expect(page).toHaveURL(/\/welcome\/home$/);
      await page.getByRole("radio", { name: new RegExp(`^${l.join}`) }).check({ force: true });
      await link(page).fill("https://homeowner.example/#invite=abc123");
    });

    test("a good one joins with one tap, then the rating page and Step 1 of 4", async ({ page, fakeApi }) => {
      await next(page).click();
      await expect(page.getByRole("heading", { name: l.rating })).toBeVisible();
      expect(accepts(fakeApi)).toEqual([{ confirmLeave: false }]);
      await page.getByRole("button", { name: l.done, exact: true }).click();
      await expect(page).toHaveURL(/\/welcome\/baseline$/);
      await expect(page.getByRole("heading", { name: l.baseline, level: 1 })).toBeVisible();
      await expect(page.getByText(l.step, { exact: true })).toBeVisible();
    });

    test("one for their own Home says so in a Toast, on the step", async ({ page, fakeApi }) => {
      fakeApi.override("POST /invites/abc123/accept", json(409, { error: "already_here" }));
      await next(page).click();
      await expect(page.locator('[data-slot="toast"]')).toContainText(l.alreadyHere);
    });

    test("a used one is explained in the field and the step stays", async ({ page, fakeApi }) => {
      fakeApi.override("POST /invites/abc123/accept", json(410, { error: "used" }));
      await next(page).click();
      await expect(link(page)).toHaveAccessibleDescription(new RegExp(l.used));
      await expect(link(page)).toHaveAttribute("aria-invalid", "true");
      await expect(page.getByRole("heading", { name: l.heading, level: 1 })).toBeVisible();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      // Editing the link clears it.
      await link(page).fill("another");
      await expect(page.getByText(l.used)).toHaveCount(0);
    });

    test("offline keeps the typed link, and the retry joins", async ({ page, fakeApi }) => {
      await page.route(/\/invites\/abc123\/accept$/, (route) => route.abort("internetdisconnected"), { times: 1 });
      await next(page).click();
      await expect(page.getByRole("alert").filter({ hasText: l.offline })).toBeVisible();
      await expect(link(page)).toHaveValue("https://homeowner.example/#invite=abc123");
      await page.getByRole("button", { name: l.retry, exact: true }).click();
      await expect(page.getByRole("heading", { name: l.rating })).toBeVisible();
      expect(accepts(fakeApi)).toHaveLength(1);
    });

    test("a failed join says so, and the message leaves with the choice", async ({ page, fakeApi }) => {
      fakeApi.override("POST /invites/abc123/accept", json(500, { error: "internal error" }));
      await next(page).click();
      await expect(page.getByRole("alert").filter({ hasText: l.refused })).toBeVisible();
      await page.getByRole("radio").first().check({ force: true });
      // The Retry goes too: it would have created a Home with the other choice's fields.
      await expect(page.getByRole("button", { name: l.retry, exact: true })).toHaveCount(0);
    });
  });
}

test.describe("pt-BR", () => {
  test.use({ locale: "pt-BR" });

  test("the first screen asks 'Onde você mora?' and the Home step counts 'de 5'", async ({ page }) => {
    await expect(page.getByRole("heading", { name: "Onde você mora?", level: 1 })).toBeVisible();
    await expect(page.getByText("Passo 1 de 5", { exact: true })).toBeVisible();
    await expect(page.getByRole("radio", { name: /^Criar um lar/ })).toBeChecked();
    await page.getByRole("radio", { name: /^Tenho um convite/ }).check({ force: true });
    await page.getByRole("button", { name: "Continuar", exact: true }).click();
    await expect(page.getByText("Este link não é um convite.", { exact: true })).toBeVisible();
  });
});

// The exit from the walk: "Entrar com outra conta" in the foot of every screen, under the step's own buttons.
for (const l of [
  { locale: "pt-BR", exit: "Entrar com outra conta", caption: "Conectado como e2e@example.test", email: /e-?mail/i },
  { locale: "en-US", exit: "Use another account", caption: "Signed in as e2e@example.test", email: /^email$/i },
] as const) {
  test.describe(`the exit from the walk, ${l.locale}`, () => {
    test.use({ locale: l.locale });

    test("signs out to the sign-in screen and the session is gone", async ({ page, baseURL }) => {
      await expect(page).toHaveURL(/\/welcome\/home$/);
      await expect(page.getByText(l.caption, { exact: true })).toBeVisible();
      await page.getByRole("button", { name: l.exit, exact: true }).click();
      await expect(page).toHaveURL(/\/signin$/);
      await expect(page.getByLabel(l.email)).toHaveValue("");
      await page.goto(new URL("/welcome/home", baseURL!).toString());
      await expect(page).toHaveURL(/\/signin$/);
    });
  });
}

test.describe("the exit from the walk, past the Home step", () => {
  test.use({ fakeState: { ...signedInResident(), onboardingStored: "home", joined: true } });

  test("a joiner's Baseline has it too: it lives in the layout", async ({ page }) => {
    await onboarding.expectOnStep(page, "How much can you usually handle?", 1, 4);
    await page.getByRole("button", { name: "Use another account", exact: true }).click();
    await expect(page).toHaveURL(/\/signin$/);
  });
});

test("the exit is disabled while the Home is being saved", async ({ page }) => {
  const saving = hold(page, /\/home$/);
  await onboarding.homeName(page).fill(HOME.name);
  await onboarding.next(page);
  await expect(page.getByRole("button", { name: "Use another account", exact: true })).toBeDisabled();
  saving.release();
  await expect(page).toHaveURL(/\/welcome\/baseline$/);
  await expect(page.getByRole("button", { name: "Use another account", exact: true })).toBeEnabled();
});

// Continue on a week with some days missing: the message sits by the button, says days are missing, and leaves with them.
for (const l of [
  {
    locale: "pt-BR",
    next: "Continuar",
    normal: "Normal",
    none: "Escolha um nível para continuar.",
    some: "Escolha um nível para os dias que faltam.",
    missing: ["quarta-feira", "quinta-feira", "sexta-feira", "sábado", "domingo"],
  },
  {
    locale: "en-US",
    next: "Continue",
    normal: "Normal",
    none: "Pick a level to continue.",
    some: "Pick a level for the remaining days.",
    missing: ["Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
  },
] as const) {
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 320, height: 568 },
  ]) {
    test.describe(`a Baseline with days missing, ${l.locale} at ${viewport.width}px`, () => {
      const state = signedInResident();
      const none = { sunday: null, monday: null, tuesday: null, wednesday: null, thursday: null, friday: null, saturday: null };
      state.profile.baseline = { ...none, monday: 14, tuesday: 14 };
      test.use({ locale: l.locale, viewport, fakeState: { ...state, onboardingStored: "home", joined: true } });

      test("Continue says days are missing, on screen, until every day has a level", async ({ page }) => {
        await page.getByRole("button", { name: l.next, exact: true }).click();
        const alert = page.getByRole("alert");
        await expect(alert).toHaveText(l.some);
        await expect(alert).toBeInViewport({ ratio: 1 });

        for (const day of l.missing) {
          await expect(alert).toBeVisible();
          await page.getByRole("radiogroup", { name: day, exact: true }).getByRole("radio", { name: l.normal, exact: true }).click();
        }
        await expect(alert).toHaveCount(0);
        await expect(page).toHaveURL(/\/welcome\/baseline$/);
      });

      test.describe("and none set", () => {
        test.use({ fakeState: { ...state, profile: { ...state.profile, baseline: none }, onboardingStored: "home", joined: true } });

        test("Continue asks for a level, on screen", async ({ page }) => {
          await page.getByRole("button", { name: l.next, exact: true }).click();
          await expect(page.getByRole("alert")).toHaveText(l.none);
          await expect(page.getByRole("alert")).toBeInViewport({ ratio: 1 });
        });
      });
    });
  }
}

// The failed report's message and Retry sit in the sticky foot, on screen even with the seven days open (#1336).
for (const l of [
  { locale: "pt-BR", next: "Continuar", retry: "Tentar de novo", sunday: "domingo" },
  { locale: "en-US", next: "Continue", retry: "Try again", sunday: "Sunday" },
] as const) {
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 320, height: 568 },
  ]) {
    test.describe(`a Baseline report that fails with the week open, ${l.locale} at ${viewport.width}px`, () => {
      const state = signedInResident();
      state.profile.baseline = { ...state.profile.baseline, monday: 4, tuesday: 14 };
      test.use({ locale: l.locale, viewport, fakeState: { ...state, onboardingStored: "home", joined: true } });

      test("the failure and Retry are on screen, and Retry goes on", async ({ page, fakeApi }) => {
        fakeApi.override("PUT /me/onboarding", json(500, { error: "internal error" }), { once: true });
        await page.getByRole("button", { name: l.next, exact: true }).click();
        await expect(page.getByRole("alert")).toBeInViewport({ ratio: 1 });
        const retry = page.getByRole("button", { name: l.retry, exact: true });
        await expect(retry).toBeInViewport({ ratio: 1 });
        await retry.click();
        await expect(page).toHaveURL(/\/welcome\/restrictions$/);
      });

      test("offline, the failure is on screen too", async ({ page }) => {
        await page.route(/\/me\/onboarding$/, (route) => (route.request().method() === "PUT" ? route.abort("internetdisconnected") : route.fallback()));
        await page.getByRole("button", { name: l.next, exact: true }).click();
        await expect(page.getByRole("alert")).toBeInViewport({ ratio: 1 });
      });

      // At 200% text the foot with a failure is taller than a small screen: it must scroll, not hide the step.
      test("at 200% text the fields still scroll clear of the foot", async ({ page, fakeApi }) => {
        fakeApi.override("PUT /me/onboarding", json(500, { error: "internal error" }));
        await page.addStyleTag({ content: "html { font-size: 200% }" });
        await page.getByRole("button", { name: l.next, exact: true }).click();
        await expect(page.getByRole("alert")).toBeVisible();
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        const last = (await page.getByRole("radiogroup", { name: l.sunday, exact: true }).boundingBox())!;
        const foot = (await page.locator('[data-slot="onboarding-foot"]').boundingBox())!;
        expect(last.y + last.height).toBeGreaterThan(0);
        expect(last.y + last.height).toBeLessThanOrEqual(foot.y);
        // The Toast's lift stops at the foot's cap, so it is not pushed off the screen.
        await page.getByRole("radiogroup", { name: l.sunday, exact: true }).getByRole("radio", { name: "Normal", exact: true }).click();
        await expect(page.locator('[data-slot="toast"]')).toBeInViewport();
      });
    });
  }
}

// A new Home has no Chores: Today says so and leads to the Catalog, and the start choice waits for them (#1242).
for (const l of [
  {
    locale: "pt-BR", notNow: "Agora não", today: "Hoje", title: "Seu lar ainda não tem afazeres", suggest: "Sugerir afazeres", add: "Adicionar 4 afazeres",
    saved: "4 afazeres adicionados. Ver lista", ask: "Quando você quer as suas tarefas?", now: "Receber minhas tarefas agora", close: "Entendi", ready: "As suas tarefas de hoje estão prontas.",
    chore: /Trocar a roupa de cama/, wrong: /Aproveite o dia|Tudo está planejado ou feito|Nada para você hoje|ainda não saiu|a caminho/,
  },
  {
    locale: "en-US", notNow: "Not now", today: "Today", title: "Your Home has no Chores yet", suggest: "Suggest Chores", add: "Add 4 Chores",
    saved: "4 Chores added. See the list", ask: "When do you want your Tasks?", now: "Get my tasks right away", close: "Got it", ready: "Your Tasks for today are ready.",
    chore: /Change the bed linen/, wrong: /Enjoy the day|Everything is planned or done|Nothing for you today|not out yet|on the way/,
  },
] as const) {
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 320, height: 568 },
  ]) {
    test.describe(`a new Home with no Chores, ${l.locale} at ${viewport.width}px`, () => {
      test.use({ locale: l.locale, viewport, fakeState: { ...signedInResident(), chores: [], dayPlan: undefined, onboardingStored: "preferences" } });

      test("ends on the empty Today, reloads, adds from the Catalog, then gets Tasks the same day", async ({ page, fakeApi }) => {
        fakeApi.use(catalogHandlers);
        fakeApi.on("POST /home/day-plan/me", (_, state) => {
          const [chore] = state.chores;
          const planned: DayPlan = {
            date: FAKE_TODAY, allocationTime: "07:00", planned: true, rejected: false, allocator: "template", energy: 8, others: [], pool: [], doneToday: [],
            mine: [{ id: "task-1", choreId: chore!.id, choreName: chore!.name, windowStart: FAKE_TODAY, windowEnd: FAKE_TODAY, currentEffort: 2, baseEffort: 2, people: 1, importance: "normal", reason: "due" }],
          };
          state.dayPlan = planned;
          return json(200, planned);
        });
        const planRequests = () => fakeApi.requests.filter((r) => r.method === "POST" && r.path === "/home/day-plan/me");
        await page.getByRole("button", { name: l.notNow, exact: true }).click();

        const empty = page.getByText(l.title);
        await expect(empty).toBeVisible();
        await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
        await expect(page.getByText(l.wrong)).toHaveCount(0);
        await expect(page.getByRole("dialog")).toHaveCount(0);
        expect(planRequests()).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
        if (process.env.SHOT) await page.screenshot({ path: `test-results/no-chores-${l.locale}-${viewport.width}.png` });
        // Closing the app, or an update, must not lose the start choice (#1430).
        await page.reload();
        await expect(empty).toBeVisible();

        await page.getByRole("button", { name: l.suggest, exact: true }).click();
        await page.getByRole("button", { name: l.suggest, exact: true }).click();
        await page.getByRole("button", { name: l.add, exact: true }).click();
        await page.getByRole("link", { name: l.saved }).click();
        await page.getByRole("navigation").getByRole("link", { name: l.today, exact: true }).click();

        const dialog = page.getByRole("dialog", { name: l.ask });
        await expect(dialog.getByRole("button", { name: l.now, exact: true })).toBeVisible();
        if (process.env.SHOT) await page.screenshot({ path: `test-results/start-choice-${l.locale}-${viewport.width}.png`, animations: "disabled" });
        await dialog.getByRole("button", { name: l.now, exact: true }).click();
        await expect(dialog.getByText(l.ready)).toBeVisible();
        await dialog.getByRole("button", { name: l.close, exact: true }).click();
        await expect(page.getByRole("button", { name: l.chore }).first()).toBeVisible();
        await expect(empty).toHaveCount(0);
        expect(planRequests()).toHaveLength(1);
      });
    });
  }
}

test.describe("the Chores read at the end of onboarding", () => {
  test.use({ fakeState: { ...signedInResident(), chores: [], dayPlan: undefined, onboardingStored: "preferences" } });
  // 06:00 in the Home, before its 7:00 plan time, so "not out yet" is what Today would say.
  test.beforeEach(({ page }) => page.clock.setFixedTime("2030-01-15T06:00:00-03:00"));

  test("shows the skeleton and no start choice until it answers", async ({ page }) => {
    const reading = hold(page, /\/home\/chores$/);
    await onboarding.skipReminders(page);
    await expect(page.getByTestId("day-plan-skeleton")).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByText("Today's plan is not out yet")).toHaveCount(0);
    reading.release();
    await expect(page.getByText("Your Home has no Chores yet")).toBeVisible();
  });

  test("Start tomorrow stays answered after a reload", async ({ page, fakeApi }) => {
    fakeApi.override("GET /home/chores", json(500, { error: "internal error" }));
    await onboarding.skipReminders(page);
    await onboarding.dismissStartChoice(page);
    await page.reload();
    await expect(page.getByText("Today's plan is not out yet")).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("when it fails, Today and the start choice show as before", async ({ page, fakeApi }) => {
    fakeApi.override("GET /home/chores", json(500, { error: "internal error" }));
    await onboarding.skipReminders(page);
    await expect(onboarding.startChoiceDialog(page)).toBeVisible();
    await onboarding.dismissStartChoice(page);
    await expect(page.getByText("Today's plan is not out yet")).toBeVisible();
    await expect(page.getByText("Your Home has no Chores yet")).toHaveCount(0);
  });
});

// The choice kept on the device is about one Home: one left over from another is dropped, not offered here.
for (const { home, offered } of [{ home: "home-1", offered: 1 }, { home: "home-old", offered: 0 }]) {
  test.describe(`a stored start choice about ${home}`, () => {
    test.use({ fakeState: signedInResident() });
    test.beforeEach(async ({ page }) => {
      await page.clock.setFixedTime("2030-01-15T06:00:00-03:00");
      await page.addInitScript(
        (value) => {
          if (sessionStorage.getItem("seeded")) return;
          sessionStorage.setItem("seeded", "1");
          localStorage.setItem("homeowner.startChoice", value);
        },
        JSON.stringify({ user: "user-1", home, at: Date.parse("2030-01-15T05:00:00-03:00") }),
      );
    });

    test(`is offered ${offered} time(s) in home-1`, async ({ page }) => {
      await page.reload();
      // The poll passes once the Home is read: only then is a choice kept or dropped.
      await expect.poll(() => page.evaluate(() => localStorage.getItem("homeowner.startChoice") !== null)).toBe(offered === 1);
      await expect(onboarding.startChoiceDialog(page)).toHaveCount(offered);
    });
  });
}

test.describe("an empty day in a Home with Chores", () => {
  test.use({ fakeState: { ...signedInResident(), dayPlan: { date: FAKE_TODAY, allocationTime: "07:00", planned: true, rejected: false, allocator: "template", energy: 8, mine: [], others: [], pool: [], doneToday: [] } } });

  test("still shows today's screen", async ({ page, fakeApi }) => {
    await expect(page.getByText("Nothing for you today")).toBeVisible();
    await expect.poll(() => fakeApi.requests.some((r) => r.path === "/home/chores")).toBe(true);
    await expect(page.getByText("Your Home has no Chores yet")).toHaveCount(0);
  });
});

// Desfazer is for the change just made: its Toast closes with the screen it was made on, so none covers the start choice.
for (const l of [
  { locale: "pt-BR", next: "Continuar", high: /^Alta/, saved: "Salvo.", undo: "Desfazer", some: "Escolha um nível para os dias que faltam.", none: "Nenhuma, continuar", notNow: "Agora não", saturday: "sábado", sunday: "domingo" },
  { locale: "en-US", next: "Continue", high: /^High/, saved: "Saved.", undo: "Undo", some: "Pick a level for the remaining days.", none: "None, continue", notNow: "Not now", saturday: "Saturday", sunday: "Sunday" },
] as const) {
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 320, height: 568 },
  ]) {
    test.describe(`a saved change's Toast in the walk, ${l.locale} at ${viewport.width}px`, () => {
      const state = signedInResident();
      state.profile.restrictions = [];
      test.use({ locale: l.locale, viewport, fakeState: { ...state, onboardingStored: "home", joined: true } });

      test("closes on the next step, and none is over the start choice", async ({ page }) => {
        const toast = page.locator('[data-slot="toast"]');
        await page.getByRole("radio", { name: l.high }).first().check({ force: true });
        await expect(toast).toContainText(l.saved);
        // A plain tap: Playwright refuses it while the Toast covers the button.
        await page.getByRole("button", { name: l.next, exact: true }).click();
        await expect(page).toHaveURL(/\/welcome\/restrictions$/);
        await expect(toast).toHaveCount(0);

        await page.getByRole("button", { name: l.none, exact: true }).click();
        await expect(page).toHaveURL(/\/welcome\/preferences$/);
        await page.getByRole("button", { name: /^(Cozinha|Kitchen): / }).click();
        await expect(toast).toContainText(l.saved);
        await page.getByRole("button", { name: l.next, exact: true }).click();
        await page.getByRole("button", { name: l.notNow, exact: true }).click();
        await expect(page.getByRole("dialog")).toBeVisible();
        await expect(toast).toHaveCount(0);
      });

      test.describe("with a day still missing", () => {
        const missing = structuredClone(state);
        missing.profile.baseline = { ...missing.profile.baseline, saturday: null, sunday: null };
        test.use({ fakeState: { ...missing, onboardingStored: "home", joined: true } });

        test("covers neither the message, the button, nor the last day scrolled to the end", async ({ page }) => {
          const day = page.getByRole("radiogroup", { name: l.saturday, exact: true });
          await day.getByRole("radio", { name: "Normal", exact: true }).click();
          const toast = page.locator('[data-slot="toast"]');
          await expect(toast).toBeVisible();
          // Hovering pauses the Toast's 3s timer, so it is still there for the measures below.
          await toast.hover();
          await page.getByRole("button", { name: l.next, exact: true }).click();
          const alert = page.getByRole("alert");
          await expect(alert).toBeVisible();
          await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));

          const box = async (of: typeof toast) => (await of.boundingBox())!;
          const over = await box(toast);
          const last = await box(page.getByRole("radiogroup", { name: l.sunday, exact: true }));
          expect(over.y + over.height).toBeLessThanOrEqual((await box(alert)).y);
          expect(last.y + last.height).toBeLessThanOrEqual(over.y);
        });

        test("covers no failure message either", async ({ page, fakeApi }) => {
          fakeApi.override("PUT /me/onboarding", json(500, { error: "internal error" }));
          for (const day of [l.saturday, l.sunday]) await page.getByRole("radiogroup", { name: day, exact: true }).getByRole("radio", { name: "Normal", exact: true }).click();
          await page.locator('[data-slot="toast"]').hover();
          await page.getByRole("button", { name: l.next, exact: true }).click();
          const alert = page.getByRole("alert");
          await expect(alert).toBeVisible();
          const over = (await page.locator('[data-slot="toast"]').boundingBox())!;
          expect(over.y + over.height).toBeLessThanOrEqual((await alert.boundingBox())!.y);
        });

        test("a failure gives way to the days message: one alert", async ({ page, fakeApi }) => {
          fakeApi.override("PUT /me/onboarding", json(500, { error: "internal error" }));
          for (const day of [l.saturday, l.sunday]) await page.getByRole("radiogroup", { name: day, exact: true }).getByRole("radio", { name: "Normal", exact: true }).click();
          await page.locator('[data-slot="toast"]').hover();
          await page.getByRole("button", { name: l.next, exact: true }).click();
          await expect(page.getByRole("alert")).toBeVisible();
          // Desfazer is how a picked day is cleared.
          await page.getByRole("button", { name: l.undo, exact: true }).click();
          await page.getByRole("button", { name: l.next, exact: true }).click();
          await expect(page.getByRole("alert")).toHaveCount(1);
          await expect(page.getByRole("alert")).toHaveText(l.some);
        });
      });
    });
  }
}
