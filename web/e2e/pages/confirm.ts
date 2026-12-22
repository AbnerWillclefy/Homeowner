import { expect, type Page } from "@playwright/test";

export const confirm = {
  heading: (page: Page) => page.getByRole("heading", { name: "Check your email", level: 1 }),

  /** The confirmation screen is open and names this address. */
  async expectFor(page: Page, email: string): Promise<void> {
    await expect(confirm.heading(page)).toBeVisible();
    await expect(page.getByText("We sent a 6-digit code to")).toContainText(email);
  },

  /** The back arrow on the hero. */
  async back(page: Page): Promise<void> {
    await page.getByRole("button", { name: "Back", exact: true }).click();
  },

  /** Types the code and submits it. */
  async enterCode(page: Page, code: string): Promise<void> {
    await page.getByLabel("Code").fill(code);
    await page.getByRole("button", { name: "Confirm", exact: true }).click();
  },

  /** The code was accepted: the account-created step shows, and its button goes on to sign-in. */
  async finish(page: Page): Promise<void> {
    await expect(page.getByRole("heading", { name: "Account created!", level: 1 })).toBeVisible();
    await page.getByRole("button", { name: "Get started", exact: true }).click();
  },
};
