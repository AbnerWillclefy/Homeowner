import { expect, type Page } from "@playwright/test";

/** Picks the nth Category (0 is the first the list offers) in the Chore Sheet's select: Radix's trigger is not a native <select>. */
export async function chooseCategory(page: Page, index: number, label = "Category"): Promise<void> {
  await page.getByRole("dialog").getByRole("combobox", { name: label }).click();
  await page.getByRole("option").nth(index).click();
}

/** Chooses Delete in the Sheet header's ⋯ menu. The menu is a dropdown, drawn outside the dialog. */
export async function deleteFromMenu(page: Page, names = { menu: "More actions", item: "Delete Chore" }): Promise<void> {
  await page.getByRole("dialog").getByRole("button", { name: names.menu }).click();
  await page.getByRole("menuitem", { name: names.item }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}
