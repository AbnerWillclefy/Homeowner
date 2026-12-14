import { test, expect } from "../fixtures";
import { fieldErrors } from "../mocks/api";
import { catalogHandlers } from "../mocks/handlers/catalog";
import { signedInHandlers } from "../mocks/handlers/signedIn";
import { RESIDENT_EMAIL, signedInResident } from "../mocks/sampleHome";
import { seedSession } from "../mocks/session";
import { launchApp } from "../pages/launch";
import { tabs } from "../pages/tabs";

// What this covers: a Home with no Chores gets suggested Chores from the Chores tab: the Catalog's questions page, the
// review page, then one POST /home/chores per checked Chore. A creation that fails is named, and Retry sends only it.

test.use({ fakeState: { ...signedInResident(), chores: [] } });

// The fake proposes one Chore per room of the default answers: bedroom, kitchen, bathroom and living room, in that order.
const PROPOSED = ["Change the bed linen", "Clean the kitchen", "Clean the bathroom", "Tidy the living room"];
const posts = (requests: { method: string; path: string; body: unknown }[]) => requests.filter((r) => r.method === "POST" && r.path === "/home/chores");

test.beforeEach(async ({ page, baseURL, fakeApi }) => {
  fakeApi.use(signedInHandlers);
  fakeApi.use(catalogHandlers);
  await seedSession(page, { email: RESIDENT_EMAIL });
  await launchApp(page, baseURL!);
  await page.getByRole("navigation").getByRole("link").nth(1).click();
  await expect(tabs.chores.empty(page)).toBeVisible();
  await page.getByRole("button", { name: "Suggest Chores" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "About your Home" })).toBeVisible();
  await page.getByRole("button", { name: "Suggest Chores", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Suggested Chores" })).toBeVisible();
});

test("the questions, the review and saving create the suggested Chores", async ({ page, fakeApi }) => {
  for (const name of PROPOSED) await expect(page.getByRole("checkbox", { name, checked: true })).toBeVisible();
  await page.getByRole("button", { name: "Add 4 Chores" }).click();

  await page.getByRole("link", { name: "4 Chores added. See the list" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Chores" })).toBeVisible();
  for (const name of PROPOSED) await expect(tabs.chores.chore(page, name)).toBeVisible();
  expect(posts(fakeApi.requests)).toHaveLength(4);
  expect(posts(fakeApi.requests).map((r) => (r.body as { name: string }).name)).toEqual(PROPOSED);
});

test("a Chore unchecked in the review is not created", async ({ page, fakeApi }) => {
  await page.getByRole("checkbox", { name: "Clean the kitchen" }).click();
  await page.getByRole("button", { name: "Add 3 Chores" }).click();
  await page.getByRole("link", { name: "3 Chores added. See the list" }).click();
  await expect(tabs.chores.chore(page, "Clean the kitchen")).toHaveCount(0);
  expect(posts(fakeApi.requests)).toHaveLength(3);
});

test("when one creation fails, the page names it and Retry creates only that one", async ({ page, fakeApi }) => {
  // The first POST fails; the other three save.
  fakeApi.override("POST /home/chores", { status: 500, body: { error: "internal error" } }, { once: true });
  await page.getByRole("button", { name: "Add 4 Chores" }).click();

  await expect(page.getByRole("alert").filter({ hasText: "We added 3. 1 is left: Change the bed linen." })).toBeVisible();
  // Only the one that failed is left to retry.
  await expect(page.getByRole("checkbox", { name: "Clean the bathroom" })).toHaveCount(0);
  // Going back would propose the saved Chores again, so the way back leads to Chores.
  await expect(page.getByRole("button", { name: "Questions" })).toHaveCount(0);
  expect(posts(fakeApi.requests)).toHaveLength(4);

  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("link", { name: "4 Chores added. See the list" })).toBeVisible();
  expect(posts(fakeApi.requests)).toHaveLength(5);
  expect(posts(fakeApi.requests).map((r) => (r.body as { name: string }).name).slice(4)).toEqual(["Change the bed linen"]);
  await page.getByRole("link", { name: "4 Chores added. See the list" }).click();
  for (const name of PROPOSED) await expect(tabs.chores.chore(page, name)).toBeVisible();
  expect(fakeApi.state.chores.map((c) => c.name).sort()).toEqual([...PROPOSED].sort());
});

test("when every creation is refused, the page says so, and unchecking them lets the rest be saved", async ({ page, fakeApi }) => {
  fakeApi.override("POST /home/chores", fieldErrors({ name: "required" }));
  await page.getByRole("button", { name: "Add 4 Chores" }).click();

  await expect(page.getByRole("alert").filter({ hasText: "Some Chores were not accepted. Uncheck them to add the rest." })).toBeVisible();
  await expect(page.getByRole("button", { name: "Questions" })).toBeEnabled();
  expect(fakeApi.state.chores).toHaveLength(0);

  for (const name of PROPOSED.slice(1)) await page.getByRole("checkbox", { name }).click();
  await expect(page.getByRole("button", { name: "Try again" })).toBeEnabled();
});
