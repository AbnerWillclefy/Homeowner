import { test, expect } from "../fixtures";
import { json, type FakeApi } from "../mocks/api";
import { catalogHandlers } from "../mocks/handlers/catalog";
import { homeHandlers } from "../mocks/handlers/home";
import { onboardingHandlers } from "../mocks/handlers/onboarding";
import { residentsHandlers } from "../mocks/handlers/residents";
import { signedInHandlers } from "../mocks/handlers/signedIn";
import { todayHandlers } from "../mocks/handlers/today";
import { hold } from "../mocks/hold";
import { RESIDENT_EMAIL, signedInResident } from "../mocks/sampleHome";
import { seedSession } from "../mocks/session";
import { launchApp, visit } from "../pages/launch";
import { onboarding, type WalkInput } from "../pages/onboarding";
import { shell } from "../pages/shell";
import { tabs } from "../pages/tabs";

// What this covers (ADR 0016): launching on Today with a stored session asks the API once, `GET /boot`, for the
// Day Plan, rank, weekly insight, Residents, Demands, onboarding, Me and Home reads together, and the hooks take their
// answers from it. A boot that fails, or a section that fails, falls back to that read's own endpoint. Other paths
// start none of it, and a person still in onboarding sees no error from the reads that answer "none".

// What the steps after the Home need; the values are not under test here.
const PROFILE: WalkInput = {
  baseline: { Monday: "Normal", Tuesday: "Normal", Wednesday: "Normal", Thursday: "Normal", Friday: "Normal", Saturday: "Normal", Sunday: "Normal" },
  restrictions: [],
  preferences: [],
  home: { name: "Nosso lar", allocationTime: "07:30" },
};

const TODAY_READS = ["/me/onboarding", "/home/day-plan", "/me/rank", "/home/insights/current", "/home/residents", "/demands"];

const ALL_READS = ["/me", "/home", ...TODAY_READS];

const count = (api: FakeApi, path: string) => api.requests.filter((r) => r.method === "GET" && r.path === path).length;

test.describe("signed in with a Home", () => {
  test.use({ fakeState: signedInResident() });

  test.beforeEach(async ({ page, fakeApi }) => {
    fakeApi.use(signedInHandlers);
    await seedSession(page, { email: RESIDENT_EMAIL });
  });

  test("Today's reads are one GET /boot, held until it answers, and no read of their own", async ({ page, baseURL, fakeApi }) => {
    const boot = hold(page, /\/boot(\?|$)/);
    const asked = page.waitForRequest(/\/boot(\?|$)/);
    await launchApp(page, baseURL!);

    await asked;
    await expect(tabs.today.heading(page)).toHaveCount(0);

    boot.release();
    await expect(tabs.today.mine(page)).toBeVisible();
    await expect(tabs.today.othersProgress(page, "Bruna Souza · 0 of 1 done")).toBeVisible();

    expect(count(fakeApi, "/boot")).toBe(1);
    for (const path of ALL_READS) expect(count(fakeApi, path), path).toBe(0);
    // The day has Tasks and no start choice is due, so the Chores are not asked for (#1242).
    expect(count(fakeApi, "/home/chores")).toBe(0);
  });

  test("a boot that fails sends each read to its own endpoint, once", async ({ page, baseURL, fakeApi }) => {
    fakeApi.override("GET /boot", { status: 500, body: { error: "internal error" } });
    await launchApp(page, baseURL!);

    await expect(tabs.today.mine(page)).toBeVisible();
    for (const path of ALL_READS) expect(count(fakeApi, path), path).toBe(1);
  });

  test("a section that fails is asked for on its own, and only that one", async ({ page, baseURL, fakeApi }) => {
    fakeApi.override("GET /me/rank", { status: 500, body: { error: "internal error" } }, { once: true });
    await launchApp(page, baseURL!);

    await expect(tabs.today.mine(page)).toBeVisible();
    await expect.poll(() => count(fakeApi, "/me/rank")).toBe(1);
    for (const path of ALL_READS.filter((p) => p !== "/me/rank")) expect(count(fakeApi, path), path).toBe(0);
    await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toHaveCount(0);
  });

  test("a read after the boot, a resume, goes to its own endpoint", async ({ page, baseURL, fakeApi }) => {
    await launchApp(page, baseURL!);
    await expect(tabs.today.mine(page)).toBeVisible();
    expect(count(fakeApi, "/home/day-plan")).toBe(0);

    // Each section was used up by the launch, so the refetch a resume starts is not served from the boot.
    await expect(async () => {
      await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange", { bubbles: true })));
      expect(count(fakeApi, "/home/day-plan")).toBeGreaterThan(0);
    }).toPass();
    expect(count(fakeApi, "/boot")).toBe(1);
  });

  test("another path starts no Today read before its own content shows", async ({ page, baseURL, fakeApi }) => {
    await visit(page, new URL("/chores", baseURL!).toString());

    await expect(tabs.chores.heading(page)).toBeVisible();
    await expect(tabs.chores.chore(page, "Wash the dishes")).toBeVisible();
    // The Shell reads the Residents once the Home answers and the rank at once, on every tab (Today's tools need them), but
    // the launch wave is Today's only (ADR 0016): the rank is asked once, not twice, and the Day Plan, which only
    // Today shows, is not asked at all.
    await expect.poll(() => count(fakeApi, "/me/rank"), { message: "/me/rank" }).toBe(1);
    expect(count(fakeApi, "/home/day-plan")).toBe(0);
  });
});

test.describe("still in onboarding", () => {
  test.use({ fakeState: { ...signedInResident(), home: null, onboardingStored: "baseline" } });

  test.beforeEach(async ({ page, fakeApi }) => {
    fakeApi.use(onboardingHandlers);
    fakeApi.use(homeHandlers);
    fakeApi.use(catalogHandlers);
    fakeApi.use(todayHandlers);
    fakeApi.use(residentsHandlers);
    // The Home has Chores, so the start choice is offered at the end of the walk (#1242).
    fakeApi.on("GET /home/chores", () => json(200, { chores: signedInResident().chores }));
    await seedSession(page, { email: RESIDENT_EMAIL });
  });

  test("lands on their step with no alert, then reads Today again once the Home exists", async ({ page, baseURL, fakeApi }) => {
    await launchApp(page, baseURL!);

    await expect(page).toHaveURL(/\/welcome\/home$/);
    // Whatever is stored, a User with no Home starts at the Home step.
    await onboarding.expectOnStep(page, "Where do you live?", 1, 5);
    // The launch reads ran inside the boot and were told there is no Home; the person sees none of that.
    expect(count(fakeApi, "/boot")).toBe(1);
    await expect(page.getByRole("alert")).toHaveCount(0);

    await onboarding.completeHome(page, PROFILE.home);
    // The server kept `baseline` as done, so the walk goes on to the Restrictions.
    await expect(page).toHaveURL(/\/welcome\/restrictions$/);
    await onboarding.completeRestrictions(page, PROFILE.restrictions);
    await onboarding.completePreferences(page, PROFILE.preferences);
    await onboarding.completeReminders(page);
    await onboarding.dismissStartChoice(page);
    await shell.expectOnToday(page);

    // The cached "none" answers did not outlive the new Home: the boot's sections were used up, so Today read them
    // from their own endpoints and shows them.
    expect(count(fakeApi, "/home/day-plan")).toBe(1);
    // The rank belongs to the User, not the Home, so the boot's answer still holds and is served without a request.
    expect(count(fakeApi, "/me/rank")).toBe(0);
    await expect(tabs.today.mine(page)).toBeVisible();
    // The page keeps an empty alert region; none of them says anything.
    await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toHaveCount(0);
  });
});
