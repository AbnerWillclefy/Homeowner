import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderApp } from "../testing";
import { stubCognito } from "./fakeCognito";
import { SignUp } from "./SignUp";

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

const PASSWORD = "Casa-limpa7x";

async function fill(password = PASSWORD, confirm = password) {
  await userEvent.type(screen.getByLabelText("Email"), "ana@exemplo.com");
  await userEvent.type(screen.getByLabelText("Password"), password);
  await userEvent.type(screen.getByLabelText("Confirm password"), confirm);
  await userEvent.click(screen.getByRole("button", { name: "Create account" }));
}

describe("SignUp", () => {
  it("signs up with the email and goes to the code step with it", async () => {
    const { sent } = stubCognito({});
    const onConfirm = vi.fn();
    renderApp(<SignUp onConfirm={onConfirm} onSignIn={() => {}} />, { locale: "en", signedIn: false });
    await fill();
    expect(onConfirm).toHaveBeenCalledWith("ana@exemplo.com");
    expect(sent("SignUp")).toEqual([expect.objectContaining({ Username: "ana@exemplo.com", Password: PASSWORD })]);
  });

  it.each([
    ["UsernameExistsException", "This email already has a login. Try signing in."],
    ["InvalidPasswordException", "That password does not follow the rules. See the list above."],
    ["InvalidParameterException", "Check the email and the password."],
    ["TooManyRequestsException", "Too many attempts. Wait a few minutes and try again."],
    ["SomethingNew", "Could not create the account. Try again."],
  ])("shows its own message for %s", async (type, message) => {
    stubCognito({ SignUp: { type } });
    const onConfirm = vi.fn();
    renderApp(<SignUp onConfirm={onConfirm} onSignIn={() => {}} />, { locale: "en", signedIn: false });
    await fill();
    expect((await screen.findByRole("alert")).textContent).toBe(message);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("says when the connection fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("offline"))));
    renderApp(<SignUp onConfirm={() => {}} onSignIn={() => {}} />, { locale: "en", signedIn: false });
    await fill();
    expect((await screen.findByRole("alert")).textContent).toMatch(/Could not reach the sign-in service/);
  });

  it("ticks the rules as the password changes, in pt-BR", async () => {
    renderApp(<SignUp onConfirm={() => {}} onSignIn={() => {}} />, { signedIn: false });
    const rules = screen.getByRole("list", { name: "Regras da senha" });
    expect(rules.textContent).not.toContain("cumprida");
    await userEvent.type(screen.getByLabelText("Senha"), "abcdefghij");
    expect(rules.textContent).toContain("10 caracteres ou mais (cumprida)");
    expect(rules.textContent).toContain("Uma letra minúscula (cumprida)");
    expect(rules.textContent).not.toContain("Um número (cumprida)");
  });

  it("refuses a password that breaks the rules without calling Cognito", async () => {
    const { fetchMock } = stubCognito({});
    renderApp(<SignUp onConfirm={() => {}} onSignIn={() => {}} />, { locale: "en", signedIn: false });
    await fill("short");
    expect((await screen.findByRole("alert")).textContent).toContain("does not follow the rules");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ["en", "Email", "Password", "Confirm password", "Create account", "Remove the space at the start or end."],
    ["pt-BR", "E-mail", "Senha", "Confirmar senha", "Criar conta", "Tire o espaço no começo ou no fim."],
  ] as const)("answers a password with a space at an end on the field, in %s, and sends nothing", async (locale, email, label, confirmLabel, button, message) => {
    const { fetchMock } = stubCognito({});
    renderApp(<SignUp onConfirm={() => {}} onSignIn={() => {}} />, { locale, signedIn: false });
    const password = screen.getByLabelText(label);
    await userEvent.type(screen.getByLabelText(email), "ana@exemplo.com");
    await userEvent.type(password, `${PASSWORD} `);
    await userEvent.type(screen.getByLabelText(confirmLabel), `${PASSWORD} `);
    expect(screen.queryByText(message)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: button }));
    expect(screen.getByText(message)).toBeTruthy();
    expect(password.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(password);
    expect(fetchMock).not.toHaveBeenCalled();
    await userEvent.type(password, "{Backspace}");
    expect(screen.queryByText(message)).toBeNull();
  });

  it("holds the submit while the two passwords differ, and says so", async () => {
    const { fetchMock } = stubCognito({});
    renderApp(<SignUp onConfirm={() => {}} onSignIn={() => {}} />, { locale: "en", signedIn: false });
    await fill(PASSWORD, "Casa-limpa8x");
    expect(screen.getByText("The passwords do not match.")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shows and hides both passwords with one button", async () => {
    renderApp(<SignUp onConfirm={() => {}} onSignIn={() => {}} />, { locale: "en", signedIn: false });
    expect(screen.getByLabelText("Password").getAttribute("type")).toBe("password");
    await userEvent.click(screen.getByRole("button", { name: "Show password" }));
    expect(screen.getByLabelText("Password").getAttribute("type")).toBe("text");
    expect(screen.getByLabelText("Confirm password").getAttribute("type")).toBe("text");
    expect(screen.getByRole("button", { name: "Hide password" })).toBeTruthy();
  });

  it("leads back to sign-in and puts focus on the heading", async () => {
    const onSignIn = vi.fn();
    renderApp(<SignUp onConfirm={() => {}} onSignIn={onSignIn} />, { signedIn: false });
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1, name: "Seu dinheiro em ordem" }));
    await userEvent.click(screen.getByRole("button", { name: "Entrar" }));
    expect(onSignIn).toHaveBeenCalled();
  });

  it.each(["pt-BR", "en"] as const)("has no axe violations in %s", async (locale) => {
    renderApp(<SignUp onConfirm={() => {}} onSignIn={() => {}} />, { locale, signedIn: false });
    const { violations } = await axe.run(document.body, { rules: { "color-contrast": { enabled: false } } });
    expect(violations.map((v) => v.id)).toEqual([]);
  });
});
