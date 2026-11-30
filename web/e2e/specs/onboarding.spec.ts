import type { ChoreWire } from "../../src/domains/chores/api/api";
import { test, expect } from "../fixtures";
import type { FakeApi } from "../mocks/api";
import { json } from "../mocks/api";
import { catalogHandlers, propose } from "../mocks/handlers/catalog";
import { homeHandlers } from "../mocks/handlers/home";
import { onboardingHandlers } from "../mocks/handlers/onboarding";
import { residentsHandlers } from "../mocks/handlers/residents";
import { todayHandlers } from "../mocks/handlers/today";
import { seedSession } from "../mocks/session";
import { launchApp, visit } from "../pages/launch";
import { onboarding, JOINER, WEEK, type Day, type Level, type WalkInput } from "../pages/onboarding";
import { signedInResident } from "../mocks/sampleHome";
import { shell } from "../pages/shell";

// What this covers: a signed-in User with no Home, from the first onboarding screen to Today, in five screens
// (Home, Baseline, Restrictions, Preferences, finish) counted "Step n of 5". The server also has an `install` step,
// but the app shows it on the finish screen, only on iOS in a browser tab, so it is not covered here: the finish
// screen on this device is the reminders alone, and it sends the one step `reminders`. A User who joined by Invite
// has a Home already, so skips the Home screen and counts "of 4".

// The levels and the points they save (src/domains/profile/logic/baselineLevels.ts).
const POINTS: Record<Level, number> = { Low: 4, Normal: 8, High: 14 };

const WEEK_LEVELS: Record<Day, Level> = {
  Monday: "Normal",
  Tuesday: "Normal",
  Wednesday: "High",
  Thursday: "Low",
  Friday: "Normal",
  Saturday: "High",
  Sunday: "Low",
};

const WALK: WalkInput = {
  baseline: WEEK_LEVELS,
  restrictions: ["Heavy lifting"],
  preferences: [{ category: "Kitchen", choice: "Like" }],
  home: { timezone: "Europe/Lisbon", allocationTime: "07:30" },
  answers: { bathrooms: 2, pets: ["Dog"] },
};

// The questionnaire starts with one bedroom, bathroom, kitchen and living room; the walk changes bathrooms and pets.
const SENT_ANSWERS = {
  rooms: { bedrooms: 1, bathrooms: 2, kitchens: 1, livingRooms: 1, laundryAreas: 0 },
  pets: ["dog"],
};

// The names the app shows and saves, built from the Catalog ids (a second bathroom is "... 2").
const REVIEW_NAMES = [
  "Change the bed linen",
  "Clean the kitchen",
  "Clean the bathroom 1",
  "Clean the bathroom 2",
  "Tidy the living room",
  "Walk the dog",
];

/**
 * The proposals the fake makes for SENT_ANSWERS, as the app sends them back to create the Home. Each name is built
 * from the proposal's own fallback name and instance, so a proposal that drifts from REVIEW_NAMES fails here.
 */
function expectedChores(): ChoreWire[] {
  const chores = propose(SENT_ANSWERS).map(({ catalogId: _id, instance, ...fields }) => ({
    ...fields,
    name: instance === null ? fields.name : `${fields.name} ${instance}`,
  }));
  expect(chores.map((chore) => chore.name)).toEqual(REVIEW_NAMES);
  return chores;
}

const bodiesOf = (api: FakeApi, method: string, path: string) =>
  api.requests.filter((request) => request.method === method && request.path === path).map((request) => request.body);

const onboardingSteps = (api: FakeApi) => bodiesOf(api, "PUT", "/me/onboarding");

test.beforeEach(async ({ page, baseURL, fakeApi }) => {
  fakeApi.use(onboardingHandlers);
  fakeApi.use(homeHandlers);
  fakeApi.use(catalogHandlers);
  fakeApi.use(todayHandlers);
  fakeApi.use(residentsHandlers);
  await seedSession(page);
  await launchApp(page, baseURL!);
});

test("a new User walks onboarding, creates the Home first and lands on Today", async ({ page, fakeApi }) => {
  // Signed in, no Home: sent to the Home step, whatever else is stored.
  await expect(page).toHaveURL(/\/welcome\/home$/);
  await onboarding.completeHomeSettings(page, WALK.home);
  await expect(onboarding.bathrooms(page)).toHaveValue("1");

  await onboarding.answerQuestions(page, WALK.answers);
  await onboarding.suggestChores(page);
  // What was typed is what the Catalog was asked about; the review shows what it proposed.
  expect(bodiesOf(fakeApi, "POST", "/catalog/proposals")).toEqual([SENT_ANSWERS]);
  await onboarding.reviewShows(page, REVIEW_NAMES);

  await onboarding.createHome(page);

  // Creating the Home does not end onboarding: it stores `home` and the walk goes on to the Baseline.
  await expect(page).toHaveURL(/\/welcome\/baseline$/);
  await expect(onboarding.startChoiceDialog(page)).toHaveCount(0);
  expect(fakeApi.state.onboardingStored).toBe("home");
  expect(onboardingSteps(fakeApi)).toEqual([]);
  expect(bodiesOf(fakeApi, "POST", "/home")).toEqual([
    { timezone: "Europe/Lisbon", allocationTime: "07:30", chores: expectedChores() },
  ]);
  expect(fakeApi.state.home).toEqual({ id: "home-1", name: "", timezone: "Europe/Lisbon", allocationTime: "07:30" });
  expect(fakeApi.state.chores.map((chore) => chore.name)).toEqual(REVIEW_NAMES);

  // One day missing: Next says so and does not leave the step or tell the server it is done.
  await onboarding.expectOnStep(page, "Your Baseline", 2, 5);
  for (const day of WEEK.slice(0, -1)) await onboarding.setBaseline(page, day, WEEK_LEVELS[day]);
  await onboarding.next(page);
  await expect(onboarding.incompleteBaselineAlert(page)).toBeVisible();
  await expect(page).toHaveURL(/\/welcome\/baseline$/);
  expect(onboardingSteps(fakeApi)).toEqual([]);

  // The six picks already made are no-ops here; the seventh completes the week.
  await onboarding.completeBaseline(page, WALK.baseline);
  // Each pick saved on its own, Monday first, as points.
  expect(bodiesOf(fakeApi, "PUT", "/me/baseline")).toEqual([
    { monday: POINTS.Normal },
    { tuesday: POINTS.Normal },
    { wednesday: POINTS.High },
    { thursday: POINTS.Low },
    { friday: POINTS.Normal },
    { saturday: POINTS.High },
    { sunday: POINTS.Low },
  ]);
  expect(fakeApi.state.profile.baseline).toEqual({
    monday: 8,
    tuesday: 8,
    wednesday: 14,
    thursday: 4,
    friday: 8,
    saturday: 14,
    sunday: 4,
  });
  expect(onboardingSteps(fakeApi)).toEqual([{ step: "baseline" }]);

  await onboarding.completeRestrictions(page, WALK.restrictions);
  expect(fakeApi.requests.filter((r) => r.path.startsWith("/me/restrictions/")).map((r) => `${r.method} ${r.path}`)).toEqual([
    "PUT /me/restrictions/heavy_lifting",
  ]);
  expect(fakeApi.state.profile.restrictions).toEqual(["heavy_lifting"]);

  await onboarding.completePreferences(page, WALK.preferences);
  // Only the pick that is not Neutral was sent.
  expect(fakeApi.requests.filter((r) => r.path.startsWith("/me/preferences/")).map((r) => [r.method, r.path, r.body])).toEqual([
    ["PUT", "/me/preferences/kitchen", { preference: "like" }],
  ]);
  expect(fakeApi.state.profile.preferences).toEqual({ kitchen: "like" });

  // Reminders is the last step: the start choice shows only now, then Today.
  await expect(onboarding.startChoiceDialog(page)).toHaveCount(0);
  await onboarding.completeReminders(page);
  await onboarding.dismissStartChoice(page);
  await shell.expectOnToday(page);
  await expect(page.getByText(/Today's plan is made at 7:30\sAM\./)).toBeVisible();
  expect(onboardingSteps(fakeApi)).toEqual([
    { step: "baseline" },
    { step: "restrictions" },
    { step: "preferences" },
    { step: "reminders" },
  ]);
  expect(fakeApi.state.onboardingStored).toBe("done");

  // A reload keeps the User in the app: the server says done, so there is no way back to onboarding.
  // The launch asks for it inside the boot.
  const readsBefore = bodiesOf(fakeApi, "GET", "/boot").length;
  await page.reload();
  await shell.expectOnToday(page);
  await expect(onboarding.startChoiceDialog(page)).toHaveCount(0);
  expect(bodiesOf(fakeApi, "GET", "/boot").length).toBeGreaterThan(readsBefore);
  expect(fakeApi.state.onboardingStored).toBe("done");
});

test("a refused Create Home shows a message, keeps what was entered, and the retry sends the same Home", async ({ page, fakeApi }) => {
  await onboarding.walkToReview(page, WALK);

  fakeApi.override("POST /home", json(500, { error: "internal error" }), { once: true });
  await onboarding.createHome(page);

  await expect(onboarding.createFailedAlert(page)).toBeVisible();
  // Still on the review, list unchanged, and the button works again instead of staying on "Creating...".
  await expect(page).toHaveURL(/\/welcome\/home$/);
  await onboarding.reviewShows(page, REVIEW_NAMES);
  await expect(onboarding.createHomeButton(page)).toBeEnabled();
  expect(fakeApi.state.home).toBeNull();
  expect(fakeApi.state.onboardingStored).toBeNull();

  // Going back shows the answers and settings are still there, and coming forward asks the Catalog nothing new.
  await onboarding.back(page);
  await expect(onboarding.bathrooms(page)).toHaveValue("2");
  await expect(onboarding.petCheckbox(page, "Dog")).toBeChecked();
  await onboarding.back(page);
  await expect(onboarding.timezone(page)).toHaveText("Europe/Lisbon");
  await expect(onboarding.allocationTime(page)).toHaveText("7:30 AM");
  await onboarding.continueFromSettings(page);
  await onboarding.suggestChores(page);
  await onboarding.reviewShows(page, REVIEW_NAMES);
  expect(bodiesOf(fakeApi, "POST", "/catalog/proposals")).toHaveLength(1);

  await onboarding.createHome(page);
  await expect(page).toHaveURL(/\/welcome\/baseline$/);

  const sent = bodiesOf(fakeApi, "POST", "/home");
  expect(sent).toHaveLength(2);
  expect(sent[1]).toEqual(sent[0]);
  expect(sent[1]).toEqual({ timezone: "Europe/Lisbon", allocationTime: "07:30", chores: expectedChores() });
  expect(fakeApi.state.home).not.toBeNull();
  expect(fakeApi.state.onboardingStored).toBe("home");
});

test.describe("a User whose server progress is past the Home step", () => {
  test.use({ fakeState: { onboardingStored: "preferences" } });

  test("creating the Home goes to the step the server kept, not back to the Baseline", async ({ page, fakeApi }) => {
    await expect(page).toHaveURL(/\/welcome\/home$/);
    await onboarding.walkToReview(page, WALK);
    await onboarding.createHome(page);

    // The server's next step is `install`, which shares the finish screen with the reminders.
    await expect(page).toHaveURL(/\/welcome\/finish$/);
    await onboarding.expectOnStep(page, "Turn on reminders", 5, 5);
    expect(fakeApi.state.onboardingStored).toBe("preferences");
  });
});

test.describe("a User who joined by Invite", () => {
  // The Home came with the Invite (`joined`), so there is no Home screen: 4 screens.
  test.use({ fakeState: { ...signedInResident(), onboardingStored: "home", joined: true } });

  test("counts 4 screens and sends one request for the finish screen, which says Skip is optional", async ({ page, fakeApi }) => {
    await expect(page).toHaveURL(/\/welcome\/baseline$/);
    // The Home exists, so there is nothing to go back to, and the count has no Home screen.
    await expect(page.getByRole("button", { name: "Back", exact: true })).toHaveCount(0);
    await onboarding.completeBaseline(page, WEEK_LEVELS, JOINER);
    await onboarding.expectOnStep(page, "Your Restrictions", 2, 4);
    // Restrictions is not skippable: no Skip until the optional screens.
    await expect(page.getByRole("button", { name: "Skip (optional)", exact: true })).toHaveCount(0);
    await onboarding.next(page);
    await onboarding.expectOnStep(page, "Your Preferences", 3, 4);

    // Skip is the same request as Next, on the optional screens only.
    await onboarding.skip(page);
    await onboarding.expectOnStep(page, "Turn on reminders", 4, 4);
    await onboarding.skip(page);
    await expect(onboarding.startChoiceDialog(page)).toBeVisible();

    // One request for both the install and reminders steps: `reminders` moves the server past `install`.
    expect(onboardingSteps(fakeApi)).toEqual([
      { step: "baseline" },
      { step: "restrictions" },
      { step: "preferences" },
      { step: "reminders" },
    ]);
    expect(fakeApi.state.onboardingStored).toBe("done");
  });
});

test.describe("a User who created the Home and reloads on the Baseline", () => {
  // The server answers `baseline` for a creator too; only `joined: false` says there was a Home screen: 5 screens.
  test.use({ fakeState: { ...signedInResident(), onboardingStored: "home" } });

  test("still counts 5 screens: Step 2 of 5", async ({ page }) => {
    await expect(page).toHaveURL(/\/welcome\/baseline$/);
    await page.reload();
    await onboarding.expectOnStep(page, "Your Baseline", 2, 5);
  });
});

test.describe("a User who joins by Invite after the first answer was `home`", () => {
  test.use({ fakeState: { ...signedInResident(), home: null, onboardingStored: null } });

  test("counts 4 screens: the Baseline is Step 1 of 4, not Step 2 of 5", async ({ page, baseURL, fakeApi }) => {
    fakeApi.on("GET /invites/abc123", () => json(200, { valid: true, expiresAt: "2030-01-22T03:00:00Z" }));
    // The rating page reads the Home's Chores and the Resident's settings; this new Home has no Chore, so it closes itself.
    fakeApi.on("GET /home/chores", () => json(200, { chores: [] }));
    fakeApi.on("GET /home/chores/settings", () => json(200, { residents: [{ you: true, chores: {} }] }));
    fakeApi.on("POST /invites/abc123/accept", (_, state) => {
      state.home = { id: "home-2", name: "", timezone: "America/Sao_Paulo", allocationTime: "07:00" };
      return json(200, state.home);
    });
    // beforeEach already opened the app at "/", so going to "/#invite=…" from there only changes the hash and the
    // token, read once at launch, is lost. An Invite link is a fresh launch: leave the app first (#951).
    await page.goto("about:blank");
    await visit(page, new URL("/#invite=abc123", baseURL!).toString());
    await page.getByRole("button", { name: "Join this Home", exact: true }).click();
    await expect(page).toHaveURL(/\/welcome\/baseline$/);
    await onboarding.expectOnStep(page, "Your Baseline", 1, 4);
  });
});
