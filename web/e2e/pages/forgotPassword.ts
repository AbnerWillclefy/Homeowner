import { expect, type Page } from "@playwright/test";

export const forgotPassword = {
  heading: (page: Page) => page.getByRole("heading", { name: "Forgot your password?", level: 1 }),
  code: (page: Page) => page.getByLabel("Code"),
  // exact: the show-password button is named "Show password" and would match a loose "New password".
  newPassword: (page: Page) => page.getByLabel("New password", { exact: true }),

  /** Types the email on the first step and asks for the code. */
  async requestCode(page: Page, email: string): Promise<void> {
    await expect(forgotPassword.heading(page)).toBeVisible();
    await page.getByLabel("Email").fill(email);
    await page.getByRole("button", { name: "Send code", exact: true }).click();
  },

  /** The code step names the address the code was sent to. */
  async expectCodeStepFor(page: Page, email: string): Promise<void> {
    await expect(page.getByRole("heading", { name: "Make a new password", level: 1 })).toBeVisible();
    await expect(page.getByText("Enter the code we sent to")).toContainText(email);
    await expect(page.getByText("Step 2 of 2")).toBeVisible();
    await expect(forgotPassword.code(page)).toBeVisible();
  },

  /** Types the code and the new password and submits. */
  async reset(page: Page, code: string, password: string): Promise<void> {
    await forgotPassword.code(page).fill(code);
    await forgotPassword.newPassword(page).fill(password);
    await page.getByRole("button", { name: "Save new password", exact: true }).click();
  },
};
