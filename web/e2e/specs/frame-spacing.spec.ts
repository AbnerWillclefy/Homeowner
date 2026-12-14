import { test, expect } from "../fixtures";
import { signedInHandlers } from "../mocks/handlers/signedIn";
import { RESIDENT_EMAIL, signedInResident } from "../mocks/sampleHome";
import { seedSession } from "../mocks/session";
import { launchApp, visit } from "../pages/launch";
import { shell, TABS } from "../pages/shell";

// What this covers: the frame applies the page spacing once (the design's hm-head, hm-scroll and hm-stack). At phone
// width the head starts 24px below the top and 16px from the left, the body's first block is 16px below the head
// (8px of head plus 8px of body), its blocks are 16px apart, and none adds its own outer padding or margin.

const TITLES: Record<(typeof TABS)[number], string> = { Today: "Hoje", Chores: "Afazeres", Home: "Seu lar", Me: "resident" };
const LABELS: Record<(typeof TABS)[number], string> = { Today: "Hoje", Chores: "Afazeres", Home: "Lar", Me: "Eu" };
const WIDTH = 390;

test.use({ locale: "pt-BR", fakeState: signedInResident(), viewport: { width: WIDTH, height: 844 } });

test.beforeEach(async ({ page, fakeApi }) => {
  fakeApi.use(signedInHandlers);
  await seedSession(page, { email: RESIDENT_EMAIL });
});

test("each tab's head and body measure the frame's spacing", async ({ page, baseURL }) => {
  await launchApp(page, baseURL!);
  for (const name of TABS) {
    await page.getByRole("navigation").getByRole("link", { name: LABELS[name], exact: true }).click();
    await expect(shell.title(page, TITLES[name])).toBeVisible();
    const body = page.locator('[data-slot="tab-body"]');
    await expect(body).toHaveCount(1);
    // Wait for the tab's first load: a skeleton is one block, the loaded tab has several.
    await expect(body.locator("> *").nth(1)).toBeVisible();

    const main = (await page.locator("main").boundingBox())!;
    // Me has no page header (the person's row is the title): its column starts where the others' head does.
    const head = name === "Me" ? { x: 16, y: main.y + 24, height: 0 } : (await page.locator('[data-slot="page-header"]').boundingBox())!;
    expect(head.y - main.y, `${name} head top`).toBe(24);
    expect(head.x, `${name} head left`).toBe(16);

    const boxes = [];
    for (const child of await body.locator("> *").all()) {
      const box = await child.boundingBox();
      if (box && box.height > 0) boxes.push(box);
    }
    expect(boxes.length, `${name} body blocks`).toBeGreaterThan(1);
    // Me's first block is the person's row, 24px down; the others' first block is 16px below the head.
    if (name === "Me") expect(boxes[0]!.y - main.y, "Me first block top").toBe(24);
    else expect(boxes[0]!.y - (head.y + head.height), `${name} head to body`).toBe(16);
    for (const [i, box] of boxes.entries()) {
      expect(box.x, `${name} block ${i} left`).toBe(16);
      expect(box.width, `${name} block ${i} width`).toBe(WIDTH - 32);
      if (i > 0) expect(box.y - (boxes[i - 1]!.y + boxes[i - 1]!.height), `${name} block ${i} gap`).toBe(16);
    }
  }
});

test("the edit screen, a Shell route outside the tabs, keeps the frame's top and bottom spacing", async ({ page }) => {
  await visit(page, "/me/edit");
  const back = page.getByRole("main").getByRole("link", { name: "Eu", exact: true });
  await expect(back).toBeVisible();
  // The NameEdit artboard draws no tab bar.
  await expect(page.getByRole("navigation")).toHaveCount(0);
  const main = (await page.locator("main").boundingBox())!;
  // The artboard's hm-bar: 8px above a 48px link.
  expect((await back.boundingBox())!.y - main.y, "back link top").toBe(8);
  expect((await back.boundingBox())!.height, "back link height").toBe(48);
  // The last block inside MeEdit's root against the Shell wrapper's bottom: exactly MeEdit's pb-8, the artboard's 32px.
  const wrapper = (await page.locator("main > div").last().boundingBox())!;
  const last = (await page.locator("main > div").last().locator("> div > *").last().boundingBox())!;
  expect(wrapper.y + wrapper.height - (last.y + last.height), "bottom").toBe(32);
});
