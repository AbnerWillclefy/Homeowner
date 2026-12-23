import type { Page } from "@playwright/test";
import { enUS } from "../../src/shared/i18n/catalogs/en-US";
import { ptBR } from "../../src/shared/i18n/catalogs/pt-BR";
import { createTranslate } from "../../src/shared/i18n/translate";
import { test, expect } from "../fixtures";
import { empty, json } from "../mocks/api";
import { CONFIRMATION_CODE } from "../mocks/cognito";
import { signedInHandlers } from "../mocks/handlers/signedIn";
import { RESIDENT_EMAIL, signedInResident } from "../mocks/sampleHome";
import { seedSession } from "../mocks/session";
import { GOOD_PASSWORD, uniqueEmail } from "../mocks/users";
import { launchApp, visit } from "../pages/launch";

// The Entrada screens (sign-in, sign-up, Confirm, Forgot password, the signed-out Invite, the Invite rating page),
// in both languages. The words come from the catalogs, so a reworded button follows them.

const translate = createTranslate({ "en-US": enUS, "pt-BR": ptBR });
const INVITE = "/#invite=abc123";
const EXPIRES = { valid: true, expiresAt: "2030-01-22T03:00:00Z" };
const NEW_PASSWORD = "Fake-New-Passw0rd-e2e";

for (const locale of ["en-US", "pt-BR"] as const) {
  const t = (key: string, params?: Record<string, string | number>) => translate(locale, key, params);
  const button = (page: Page, key: string) => page.getByRole("button", { name: t(key), exact: true });
  const heading = (page: Page, key: string) => page.getByRole("heading", { name: t(key), level: 1 });

  test.describe(locale, () => {
    test.use({ locale, viewport: { width: 390, height: 844 }, fakeState: { onboardingStored: "done" } });

    test("sign-in: the show-password button sits inside the field and reveals what was typed", async ({ page, baseURL, fakeCognito: _ }) => {
      await launchApp(page, baseURL!);
      await expect(heading(page, "signIn.heading")).toBeVisible();
      const password = page.getByLabel(t("signIn.passwordLabel"), { exact: true });
      await password.fill("hunter2");
      const eye = page.getByRole("button", { name: t("auth.showPassword") });
      // Inside the box that holds the input: the same parent, not a button beside the field.
      await expect(password.locator("xpath=..").getByRole("button", { name: t("auth.showPassword") })).toBeVisible();
      await expect(password).toHaveAttribute("type", "password");
      await eye.click();
      await expect(password).toHaveAttribute("type", "text");
      await expect(password).toHaveValue("hunter2");
      await eye.click();
      await expect(password).toHaveAttribute("type", "password");
    });

    test("sign-in: an empty form is answered on its fields in the app's language, with no request", async ({ page, baseURL, fakeCognito }) => {
      await launchApp(page, baseURL!);
      await button(page, "signIn.submit").click();
      const email = page.getByLabel(t("signIn.emailLabel"));
      await expect(page.getByText(t("auth.empty.email"), { exact: true })).toBeVisible();
      await expect(page.getByText(t("auth.empty.password"), { exact: true })).toBeVisible();
      await expect(email).toHaveAttribute("aria-invalid", "true");
      await expect(email).toBeFocused();
      expect(fakeCognito.requests).toEqual([]);
    });

    test("sign-in: the forgot-password link is in the password label's row and opens Forgot password", async ({ page, baseURL, fakeCognito: _ }) => {
      await launchApp(page, baseURL!);
      const field = page.locator("[data-slot=field]").filter({ has: page.getByLabel(t("signIn.passwordLabel"), { exact: true }) });
      await expect(field.getByText(t("signIn.passwordLabel"), { exact: true })).toBeVisible();
      await field.getByRole("button", { name: t("signIn.forgotPassword"), exact: true }).click();
      await expect(page).toHaveURL(/\/forgot-password$/);
      await expect(heading(page, "forgot.heading")).toBeVisible();
      await expect(page.getByText(t("forgot.progress", { step: 1, total: 2 }))).toBeVisible();
    });

    test("forgot password: a weak new password shows the rule error on the field and asks Cognito nothing", async ({ page, baseURL, fakeCognito }, info) => {
      const email = uniqueEmail(info);
      fakeCognito.addUser({ email, password: GOOD_PASSWORD, confirmed: true });
      await visit(page, new URL("/forgot-password", baseURL!).toString());
      await page.getByLabel(t("signIn.emailLabel")).fill(email);
      await button(page, "forgot.send").click();
      await expect(page.getByText(t("forgot.progress", { step: 2, total: 2 }))).toBeVisible();
      await page.getByLabel(t("confirm.codeLabel")).fill(CONFIRMATION_CODE);
      const password = page.getByLabel(t("forgot.newPasswordLabel"), { exact: true });
      await password.fill("casa");
      await button(page, "forgot.submit").click();

      await expect(page.getByRole("alert").filter({ hasText: new RegExp(`^${t("forgot.weakPassword", { rules: "" }).trim()}`) })).toBeVisible();
      await expect(password).toHaveAttribute("aria-invalid", "true");
      await expect(page).toHaveURL(/\/forgot-password$/);
      expect(fakeCognito.requests.map((r) => r.action)).toEqual(["ForgotPassword"]);

      // A password that meets the policy goes out, and the error is gone.
      await password.fill(NEW_PASSWORD);
      await expect(password).not.toHaveAttribute("aria-invalid", "true");
      await button(page, "forgot.submit").click();
      await expect(page).toHaveURL(/\/signin$/);
      expect(fakeCognito.requests.map((r) => r.action)).toEqual(["ForgotPassword", "ConfirmForgotPassword"]);
    });

    test("confirm: a pasted code with a space lands in the one input and confirms the e-mail", async ({ page, baseURL, fakeCognito }, info) => {
      const email = uniqueEmail(info);
      await launchApp(page, baseURL!);
      await button(page, "signIn.newHereAction").click();
      // The heading: sign-in has the same two labels, so waiting for one of them would fill the screen that is leaving.
      await expect(heading(page, "signUp.heading")).toBeVisible();
      await page.getByLabel(t("signUp.emailLabel")).fill(email);
      await page.getByLabel(t("signUp.passwordLabel"), { exact: true }).fill(GOOD_PASSWORD);
      await button(page, "signUp.submit").click();
      await expect(heading(page, "confirm.heading")).toBeVisible();

      const code = page.getByLabel(t("confirm.codeLabel"));
      await expect(code).toHaveAttribute("maxlength", "6");
      await code.focus();
      const pasted = `${CONFIRMATION_CODE.slice(0, 3)} ${CONFIRMATION_CODE.slice(3)}`;
      await page.evaluate((text) => {
        const data = new DataTransfer();
        data.setData("text", text);
        document.activeElement!.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
      }, pasted);
      await expect(code).toHaveValue(CONFIRMATION_CODE);

      await button(page, "confirm.submit").click();
      await expect(heading(page, "confirm.done.heading")).toBeVisible();
      await button(page, "confirm.done.cta").click();
      await expect(page).toHaveURL(/\/signin$/);
      expect(fakeCognito.requests.map((r) => r.action)).toEqual(["SignUp", "ConfirmSignUp"]);
    });

    test("an Invite link signed out lands on /invite, and the Invite survives sign-up, confirmation and sign-in to the rating page", async ({ page, baseURL, fakeApi, fakeCognito }, info) => {
      const email = uniqueEmail(info);
      fakeApi.on("GET /invites/abc123", () => json(200, EXPIRES));
      fakeApi.on("GET /home/chores/settings", () => json(200, { residents: [{ you: true, chores: {} }] }));
      fakeApi.on("POST /invites/abc123/accept", (_, state) => {
        state.home = { id: "home-2", name: "Nosso lar", timezone: "America/Sao_Paulo", allocationTime: "07:00" };
        return json(200, state.home);
      });
      Object.assign(fakeApi.state, { ...signedInResident(), home: null, onboardingStored: null, user: { id: "user-1", email } });
      fakeApi.use(signedInHandlers);

      await visit(page, new URL(INVITE, baseURL!).toString());
      await expect(page).toHaveURL(/\/invite$/);
      await expect(heading(page, "invite.signedOut.heading")).toBeVisible();
      await expect(page.getByText(t("invite.signedOut.expiry", { date: locale === "pt-BR" ? "22 de janeiro" : "January 22" }))).toBeVisible();

      await button(page, "invite.signedOut.create").click();
      await expect(page).toHaveURL(/\/signup$/);
      await page.getByLabel(t("signUp.emailLabel")).fill(email);
      await page.getByLabel(t("signUp.passwordLabel"), { exact: true }).fill(GOOD_PASSWORD);
      await button(page, "signUp.submit").click();
      await page.getByLabel(t("confirm.codeLabel")).fill(CONFIRMATION_CODE);
      await button(page, "confirm.submit").click();
      await button(page, "confirm.done.cta").click();
      await expect(page).toHaveURL(/\/signin$/);
      await page.getByLabel(t("signIn.passwordLabel"), { exact: true }).fill(GOOD_PASSWORD);
      await button(page, "signIn.submit").click();

      await button(page, "invite.join.submit").click();
      await expect(heading(page, "invite.rating.heading")).toBeVisible();
      await expect(page.getByText(t("invite.rating.joined", { home: "Nosso lar" }))).toBeVisible();
      await button(page, "invite.rating.done").click();
      await expect(page.getByText(t("onboarding.progress", { step: 1, total: 4 }), { exact: true })).toBeVisible();
      expect(fakeCognito.requests.map((r) => r.action)).toEqual(["SignUp", "ConfirmSignUp", "InitiateAuth"]);
    });

    test("/invite with no Invite goes to sign-in", async ({ page, baseURL }) => {
      await visit(page, new URL("/invite", baseURL!).toString());
      await expect(page).toHaveURL(/\/signin$/);
    });

    test.describe("the rating page", () => {
      test.use({ fakeState: signedInResident() });

      test.beforeEach(async ({ page, baseURL, fakeApi }) => {
        fakeApi.use(signedInHandlers);
        fakeApi.on("GET /invites/abc123", () => json(200, EXPIRES));
        fakeApi.on("GET /home/chores/settings", () => json(200, { residents: [{ you: true, chores: {} }] }));
        fakeApi.on("PUT /home/chores/{id}/restriction", () => empty());
        fakeApi.on("DELETE /home/chores/{id}/restriction", () => empty());
        fakeApi.on("POST /invites/abc123/accept", (_, state) => json(200, state.home));
        await seedSession(page, { email: RESIDENT_EMAIL });
        await visit(page, new URL(INVITE, baseURL!).toString());
        await button(page, "invite.leave.confirm").click();
        await expect(heading(page, "invite.rating.heading")).toBeVisible();
      });

      test("is a page in place of the tabs, with one row per Chore", async ({ page }) => {
        await expect(page.getByRole("navigation")).toHaveCount(0);
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page.getByRole("radiogroup")).toHaveCount(3);
        await expect(page.getByRole("checkbox", { name: t("invite.rating.restricted") })).toHaveCount(3);
      });

      test("skipping from the top bar ends the rating and shows the start choice", async ({ page }) => {
        await button(page, "invite.rating.skip").click();
        await expect(page.getByRole("heading", { name: t("startChoice.heading") })).toBeVisible();
        await expect(page.getByRole("heading", { name: t("invite.rating.heading") })).toHaveCount(0);
      });

      test("'I cannot do this Chore' disables that row's preference and no other", async ({ page }) => {
        const group = (chore: string) => page.getByRole("radiogroup", { name: t("invite.rating.preferenceOf", { chore }) });
        await expect(group("Wash the dishes").getByRole("radio")).toHaveCount(3);
        await page.getByRole("group", { name: "Wash the dishes" }).getByRole("checkbox").click();
        for (const radio of await group("Wash the dishes").getByRole("radio").all()) await expect(radio).toBeDisabled();
        for (const radio of await group("Mop the floors").getByRole("radio").all()) await expect(radio).toBeEnabled();
        // Unchecking brings the control back, with its saved value.
        await page.getByRole("group", { name: "Wash the dishes" }).getByRole("checkbox").click();
        for (const radio of await group("Wash the dishes").getByRole("radio").all()) await expect(radio).toBeEnabled();
      });
    });
  });
}
