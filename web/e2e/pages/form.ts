import { expect, type Page } from "@playwright/test";

/** An alert shows this text: the form's (always present, so the text is what counts) or a field's own line. */
export async function expectFormError(page: Page, text: string): Promise<void> {
  await expect(page.getByRole("alert").filter({ hasText: text })).toBeVisible();
}
