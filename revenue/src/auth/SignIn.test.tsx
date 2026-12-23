import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderApp } from "../testing";
import { SignIn } from "./SignIn";

beforeEach(() => localStorage.clear());

const noop = { onForgot: () => {}, onSignUp: () => {}, onNeedsConfirm: () => {} };

describe("SignIn", () => {
  it("offers sign-in, forgot password and create account in pt-BR, with no links", () => {
    const { container } = renderApp(<SignIn {...noop} />, { signedIn: false });
    expect(screen.getByRole("heading", { level: 1, name: "Que bom te ver de novo" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Entrar" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Esqueci a senha" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Criar conta" })).toBeTruthy();
    expect(container.querySelector("a")).toBeNull();
  });

  it("folds language and theme under a closed Configurações, and switches the language from there", async () => {
    renderApp(<SignIn {...noop} />, { signedIn: false });
    const details = screen.getByText("Configurações").closest("details")!;
    expect(details.open).toBe(false);
    expect(details.contains(screen.getByRole("radio", { name: "English" }))).toBe(true);
    await userEvent.click(screen.getByText("Configurações"));
    expect(details.open).toBe(true);
    await userEvent.click(screen.getByRole("radio", { name: "English" }));
    expect(screen.getByRole("heading", { level: 1 }).textContent).not.toBe("Que bom te ver de novo");
  });

  it("opens sign-up and forgot password from their buttons", async () => {
    const onSignUp = vi.fn();
    const onForgot = vi.fn();
    renderApp(<SignIn {...noop} onSignUp={onSignUp} onForgot={onForgot} />, { signedIn: false });
    await userEvent.click(screen.getByRole("button", { name: "Criar conta" }));
    await userEvent.click(screen.getByRole("button", { name: "Esqueci a senha" }));
    expect(onSignUp).toHaveBeenCalled();
    expect(onForgot).toHaveBeenCalled();
  });

  it("starts with the email it was given", () => {
    renderApp(<SignIn {...noop} initialEmail="ana@exemplo.com" />, { signedIn: false });
    expect((screen.getByLabelText("E-mail") as HTMLInputElement).value).toBe("ana@exemplo.com");
  });

  it("says the same thing for any wrong credentials, without naming the email", async () => {
    const { auth } = renderApp(<SignIn {...noop} />, { signedIn: false, locale: "en" });
    vi.mocked(auth.signIn).mockResolvedValue({ kind: "not-authorized" });
    await userEvent.type(screen.getByLabelText("Email"), "nobody@x.com");
    await userEvent.type(screen.getByLabelText("Password"), "wrong");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("The email or password is wrong.");
    expect(alert.textContent).not.toContain("nobody@x.com");
  });

  it("asks once for Enter pressed twice, and keeps the focus on the button through the answer", async () => {
    const { auth } = renderApp(<SignIn {...noop} />, { signedIn: false, locale: "en" });
    let answer: () => void = () => {};
    vi.mocked(auth.signIn).mockReturnValue(new Promise((resolve) => (answer = () => resolve({ kind: "not-authorized" }))));
    await userEvent.type(screen.getByLabelText("Email"), "nobody@x.com");
    await userEvent.type(screen.getByLabelText("Password"), "wrong{Enter}{Enter}");
    const button = screen.getByRole("button", { name: "Signing in…" }) as HTMLButtonElement;
    // jsdom keeps focus on a disabled element where a browser drops it, so this is what can fail.
    expect(button.disabled).toBe(false);
    answer();
    await screen.findByRole("alert");
    expect(auth.signIn).toHaveBeenCalledTimes(1);
  });

  it("sends an unconfirmed email to the code step instead of an error", async () => {
    const onNeedsConfirm = vi.fn();
    const { auth } = renderApp(<SignIn {...noop} onNeedsConfirm={onNeedsConfirm} />, { signedIn: false, locale: "en" });
    vi.mocked(auth.signIn).mockResolvedValue({ kind: "not-confirmed" });
    await userEvent.type(screen.getByLabelText("Email"), " ana@x.com ");
    await userEvent.type(screen.getByLabelText("Password"), "pw");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(onNeedsConfirm).toHaveBeenCalledWith("ana@x.com");
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
