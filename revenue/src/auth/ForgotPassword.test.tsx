import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderApp } from "../testing";
import { stubCognito } from "./fakeCognito";
import { ForgotPassword } from "./ForgotPassword";

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

async function toCodeStep(answers: Parameters<typeof stubCognito>[0] = {}) {
  const cognito = stubCognito(answers);
  renderApp(<ForgotPassword onBack={() => {}} />, { locale: "en", signedIn: false });
  await userEvent.type(screen.getByLabelText("Email"), "a@b.c");
  await userEvent.click(screen.getByRole("button", { name: "Send code" }));
  await screen.findByLabelText("Code");
  return cognito;
}

async function submitCode(password = "Passw0rd!xx", confirm = password) {
  await userEvent.type(screen.getByLabelText("Code"), "123456");
  await userEvent.type(screen.getByLabelText("New password"), password);
  await userEvent.type(screen.getByLabelText("Confirm password"), confirm);
  await userEvent.click(screen.getByRole("button", { name: "Save new password" }));
}

describe("ForgotPassword", () => {
  it("answers a new password with a space at an end on the field, and sends nothing", async () => {
    const { sent } = await toCodeStep({ ConfirmForgotPassword: { type: "CodeMismatchException" } });
    await submitCode();
    const refused = await screen.findByText("That code is wrong. Check your email and try again.");
    await userEvent.clear(screen.getByLabelText("Code"));
    await userEvent.clear(screen.getByLabelText("New password"));
    await userEvent.clear(screen.getByLabelText("Confirm password"));
    await submitCode(" Passw0rd!xx");
    expect(refused.isConnected).toBe(false);
    expect(screen.getByText("Remove the space at the start or end.")).toBeTruthy();
    expect(screen.getByLabelText("New password").getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(screen.getByLabelText("New password"));
    expect(sent("ConfirmForgotPassword")).toHaveLength(1);

    // A step back and forward starts over: nothing was tried on the new code step.
    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    await userEvent.type(screen.getByLabelText("Email"), "a@b.c");
    await userEvent.click(screen.getByRole("button", { name: "Send code" }));
    await screen.findByLabelText("Code");
    expect(screen.queryByText("Remove the space at the start or end.")).toBeNull();
  });

  it("counts the step above the title: Step 1 of 2 on the email, Step 2 of 2 on the code", async () => {
    stubCognito({});
    renderApp(<ForgotPassword onBack={() => {}} />, { locale: "en", signedIn: false });
    expect(screen.getByText("Step 1 of 2")).toBeTruthy();
    await userEvent.type(screen.getByLabelText("Email"), "a@b.c");
    await userEvent.click(screen.getByRole("button", { name: "Send code" }));
    expect(await screen.findByText("Step 2 of 2")).toBeTruthy();
    expect(screen.queryByText("Step 1 of 2")).toBeNull();
  });

  it("moves from email to code to done, sending the code and the new password", async () => {
    const { sent } = await toCodeStep();
    await submitCode();
    expect(await screen.findByText("Password changed. Sign in with the new password.")).toBeTruthy();
    expect(sent("ConfirmForgotPassword")).toEqual([{ ClientId: "testclientid", Username: "a@b.c", ConfirmationCode: "123456", Password: "Passw0rd!xx" }]);
  });

  it("always says the code is on its way only if the email has a login", async () => {
    await toCodeStep({ ForgotPassword: { type: "UserNotFoundException" } });
    expect(screen.getByText("If a@b.c has a login, the code is on its way. Type it below.")).toBeTruthy();
  });

  it("shows the mismatch message, and Back clears it and returns to the email", async () => {
    await toCodeStep();
    stubCognito({ ConfirmForgotPassword: { type: "CodeMismatchException" } });
    await submitCode();
    expect(await screen.findByText("That code is wrong. Check your email and try again.")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByLabelText("Email")).toBeTruthy();
    expect(screen.queryByText("That code is wrong. Check your email and try again.")).toBeNull();
  });

  it("falls back to the generic message for an unknown failure kind", async () => {
    await toCodeStep();
    stubCognito({ ConfirmForgotPassword: { type: "SomethingNew" } });
    await submitCode();
    expect(await screen.findByText("Could not finish. Try again.")).toBeTruthy();
  });

  it("holds the submit while the passwords differ", async () => {
    const { fetchMock } = await toCodeStep();
    const before = fetchMock.mock.calls.length;
    await submitCode("Passw0rd!xx", "Passw0rd!xy");
    expect(screen.getByText("The passwords do not match.")).toBeTruthy();
    expect(fetchMock.mock.calls.length).toBe(before);
  });

  it("refuses a password that breaks the rules without calling Cognito", async () => {
    const { fetchMock } = await toCodeStep();
    const before = fetchMock.mock.calls.length;
    await submitCode("short");
    expect((await screen.findByRole("alert")).textContent).toContain("does not follow the rules");
    expect(fetchMock.mock.calls.length).toBe(before);
  });
});
