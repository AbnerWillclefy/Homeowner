import type { Page } from "@playwright/test";
import { test, expect } from "../fixtures";
import { hold } from "../mocks/hold";
import { GOOD_PASSWORD, uniqueEmail } from "../mocks/users";
import { confirm } from "../pages/confirm";
import { forgotPassword } from "../pages/forgotPassword";
import { launchApp } from "../pages/launch";
import { signIn } from "../pages/signIn";
import { signUp } from "../pages/signUp";

// Pressing a button by keyboard must leave the focus on it when the request comes back (WCAG 2.4.3): a button that is
// `disabled` while it runs drops it to the page body.

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

/** Presses Enter on the button, waits for what the answer shows, and expects the button to still hold the focus. */
async function press(page: Page, name: string, answered: () => Promise<void>): Promise<void> {
  await button(page, name).focus();
  await page.keyboard.press("Enter");
  await answered();
  await expect(button(page, name)).toBeFocused();
}

/** Waits for the screen: its fields have the sign-in screen's labels, so filling too early writes on the wrong one. */
async function openSignUp(page: Page): Promise<void> {
  await signIn.openSignUp(page);
  await signUp.expectVisible(page);
}

test.beforeEach(async ({ page, baseURL, fakeCognito: _ }) => {
  await launchApp(page, baseURL!);
  await signIn.expectVisible(page);
});

test("a wrong password keeps the focus on Sign in", async ({ page, fakeCognito }, info) => {
  const email = uniqueEmail(info);
  fakeCognito.addUser({ email, password: GOOD_PASSWORD, confirmed: true });
  await signIn.email(page).fill(email);
  await signIn.password(page).fill("Fake-Wrong-Passw0rd");
  await press(page, "Sign in", () => signIn.expectError(page, "The email or password is not right. Check both and try again."));
});

test("Enter pressed twice on sign-in sends one request", async ({ page, fakeCognito }, info) => {
  const email = uniqueEmail(info);
  fakeCognito.addUser({ email, password: GOOD_PASSWORD, confirmed: true });
  await signIn.email(page).fill(email);
  await signIn.password(page).fill("Fake-Wrong-Passw0rd");
  const held = hold(page, /cognito-idp/);
  await signIn.password(page).press("Enter");
  await expect(button(page, "Sign in")).toHaveAttribute("aria-busy", "true");
  await signIn.password(page).press("Enter");
  held.release();
  await signIn.expectError(page, "The email or password is not right. Check both and try again.");
  expect(fakeCognito.requests.map((r) => r.action)).toEqual(["InitiateAuth"]);
});

test("a refused sign-up keeps the focus on Create account", async ({ page, fakeCognito }, info) => {
  const email = uniqueEmail(info);
  fakeCognito.addUser({ email, password: GOOD_PASSWORD, confirmed: true });
  await openSignUp(page);
  await signUp.fill(page, { email, password: GOOD_PASSWORD });
  await press(page, "Create account", () =>
    signUp.expectError(page, "That email is already signed up. Sign in instead, or confirm it if you never entered the code."),
  );
});

test("on the code screen, a wrong code and Send another code keep the focus", async ({ page }, info) => {
  await openSignUp(page);
  await signUp.fill(page, { email: uniqueEmail(info), password: GOOD_PASSWORD });
  await signUp.submitForm(page);
  await page.getByLabel("Code").fill("000000");
  await press(page, "Confirm", () => expect(page.getByLabel("Code")).toHaveAttribute("aria-invalid", "true"));
  await press(page, "Send another code", () => expect(page.getByText("A new code is on its way. Use the latest email.", { exact: true })).toBeVisible());
  await expect(confirm.heading(page)).toBeVisible();
});

test("on forgot password, a wrong code and Send another code keep the focus", async ({ page, fakeCognito }, info) => {
  const email = uniqueEmail(info);
  fakeCognito.addUser({ email, password: GOOD_PASSWORD, confirmed: true });
  await signIn.openForgotPassword(page);
  await forgotPassword.requestCode(page, email);
  await forgotPassword.code(page).fill("000000");
  await forgotPassword.newPassword(page).fill("Fake-New-Passw0rd-e2e");
  await press(page, "Save new password", () => expect(forgotPassword.code(page)).toHaveAttribute("aria-invalid", "true"));
  await press(page, "Send another code", () => expect(page.getByText("A new code is on its way. Use the latest email.", { exact: true })).toBeVisible());
});
