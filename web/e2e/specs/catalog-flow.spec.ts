import { test, expect } from "../fixtures";
import { fieldErrors } from "../mocks/api";
import { catalogHandlers } from "../mocks/handlers/catalog";
import { signedInHandlers } from "../mocks/handlers/signedIn";
import { RESIDENT_EMAIL, signedInResident } from "../mocks/sampleHome";
import { seedSession } from "../mocks/session";
import { launchApp } from "../pages/launch";
import { tabs } from "../pages/tabs";

// What this covers: a Home with no Chores gets suggested Chores from the Chores tab: the Catalog's questions, the
// review, then one POST /home/chores per kept Chore. A creation that fails is named, and Retry sends only it.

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
  await expect(page.getByRole("dialog", { name: "Add from the Catalog" })).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Suggest Chores", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Review your Chores" })).toBeVisible();
});

test("the questions, the review and saving create the suggested Chores", async ({ page, fakeApi }) => {
  const dialog = page.getByRole("dialog");
  for (const name of PROPOSED) await expect(dialog.getByText(name, { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Add 4 Chores" }).click();

  await expect(dialog).toHaveCount(0);
  for (const name of PROPOSED) await expect(tabs.chores.chore(page, name)).toBeVisible();
  expect(posts(fakeApi.requests)).toHaveLength(4);
  expect(posts(fakeApi.requests).map((r) => (r.body as { name: string }).name)).toEqual(PROPOSED);
});

test("a Chore removed in the review is not created", async ({ page, fakeApi }) => {
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Remove Clean the kitchen" }).click();
  await dialog.getByRole("button", { name: "Yes, remove" }).click();
  await dialog.getByRole("button", { name: "Add 3 Chores" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(tabs.chores.chore(page, "Clean the kitchen")).toHaveCount(0);
  expect(posts(fakeApi.requests)).toHaveLength(3);
});

test("when one creation fails, the message names it and Retry creates only that one", async ({ page, fakeApi }) => {
  // The first POST fails; the other three save.
  fakeApi.override("POST /home/chores", { status: 500, body: { error: "internal error" } }, { once: true });
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Add 4 Chores" }).click();

  await expect(dialog.getByRole("alert").filter({ hasText: "1 Chore was not saved: Change the bed linen." })).toBeVisible();
  // Only the one that failed is left to retry.
  await expect(dialog.getByText("Clean the bathroom", { exact: true })).toHaveCount(0);
  // Going back would propose the saved Chores again.
  await expect(dialog.getByRole("button", { name: "Back" })).toBeDisabled();
  expect(posts(fakeApi.requests)).toHaveLength(4);

  await dialog.getByRole("button", { name: "Try again" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("4 Chores added.", { exact: true })).toBeVisible();
  expect(posts(fakeApi.requests)).toHaveLength(5);
  expect(posts(fakeApi.requests).map((r) => (r.body as { name: string }).name).slice(4)).toEqual(["Change the bed linen"]);
  for (const name of PROPOSED) await expect(tabs.chores.chore(page, name)).toBeVisible();
  expect(fakeApi.state.chores.map((c) => c.name).sort()).toEqual([...PROPOSED].sort());
});

test("when every creation is refused, the review says so and nothing is added", async ({ page, fakeApi }) => {
  fakeApi.override("POST /home/chores", fieldErrors({ name: "required" }));
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Add 4 Chores" }).click();

  await expect(dialog.getByRole("alert").filter({ hasText: "No Chore was saved. Fix the ones marked and try again." })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Back" })).toBeEnabled();
  expect(fakeApi.state.chores).toHaveLength(0);
});
