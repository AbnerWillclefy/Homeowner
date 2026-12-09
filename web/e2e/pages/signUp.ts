import { expect, type Page } from "@playwright/test";
import { expectFormError } from "./form";

export const signUp = {
  heading: (page: Page) => page.getByRole("heading", { name: "Let's share the house", level: 1 }),
  email: (page: Page) => page.getByLabel("Email"),
  // exact: the field has a "Show password" button inside it that a loose label would also match.
  password: (page: Page) => page.getByLabel("Password", { exact: true }),
  submit: (page: Page) => page.getByRole("button", { name: "Create account", exact: true }),

  async expectVisible(page: Page): Promise<void> {
    await expect(signUp.heading(page)).toBeVisible();
    await expect(signUp.submit(page)).toBeVisible();
  },

  async fill(page: Page, values: { email: string; password: string }): Promise<void> {
    await signUp.email(page).fill(values.email);
    await signUp.password(page).fill(values.password);
  },

  async submitForm(page: Page): Promise<void> {
    await signUp.submit(page).click();
  },

  expectError: expectFormError,
};
