// @vitest-environment jsdom
import { act, createElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { mountWithI18n } from "../../../shared/ui/testing";
import { ThemeContext } from "../../../shared/theme/context";
import { ToastContext } from "../../../shared/ui/useToast";
import { Confirm } from "./Confirm";
import { ForgotPassword } from "./ForgotPassword";
import { SignIn } from "./SignIn";
import { SignUp } from "./SignUp";

// Every entry form answers an empty or malformed field itself. The tests press the submit button: with the browser's
// own validation on (no `noValidate`), jsdom stops there as a browser does and no message is drawn.

const EMAIL = "Enter your email.";
const PASSWORD = "Enter the password.";
const CODE = "Enter the code.";
const MALFORMED = "Check the email and the details you typed, then try again.";

describe("entry forms", () => {
  const { render, container } = mountWithI18n();
  const send = vi.fn().mockResolvedValue({ kind: "ok" });
  const input = (name: string) => container().querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
  const submit = () => act(async () => container().querySelector<HTMLButtonElement>('button[type="submit"]')!.click());
  /** The message a field is described by. */
  const errorOf = (name: string) =>
    (input(name).getAttribute("aria-describedby") ?? "").split(" ").map((id) => document.getElementById(id)?.textContent).join(" ");
  const mount = (node: ReactNode) => {
    send.mockClear();
    render(
      createElement(
        ThemeContext.Provider,
        { value: { choice: "system", applied: "dark", setChoice: vi.fn() } },
        createElement(ToastContext.Provider, { value: { show: vi.fn(), dismiss: vi.fn() } as never }, node),
      ),
    );
  };
  const forgot = () => createElement(ForgotPassword, { request: send, reset: send, onReset() {}, onBack() {} });

  it.each([
    ["sign-in", () => createElement(SignIn, { logIn: send, resend: send, onNeedsConfirm() {}, onNeedsSignUp() {}, onForgotPassword() {} }), { email: EMAIL, password: PASSWORD }],
    ["sign-up", () => createElement(SignUp, { register: send, onRegistered() {}, onHaveLogin() {} }), { email: EMAIL, password: PASSWORD }],
    ["confirm", () => createElement(Confirm, { email: "ana@example.test", confirm: send, resend: send, onConfirmed() {}, onBack() {} }), { code: CODE }],
    ["forgot password, step 1", forgot, { email: EMAIL }],
  ])("%s: an empty submit names each field, focuses the first and sends nothing", async (_, form, messages) => {
    mount(form());
    await submit();
    const names = Object.keys(messages);
    expect(names.length).toBeGreaterThan(0);
    for (const [name, message] of Object.entries(messages)) expect(errorOf(name)).toContain(message);
    expect(document.activeElement).toBe(input(names[0]!));
    expect(send).not.toHaveBeenCalled();
  });

  it("forgot password, step 2: an empty code and a weak password are both answered", async () => {
    mount(forgot());
    input("email").value = "ana@example.test";
    await submit();
    send.mockClear();
    input("password").value = "casa";
    await submit();
    expect(errorOf("code")).toContain(CODE);
    expect(input("password").getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(input("code"));
    expect(send).not.toHaveBeenCalled();
  });

  it("a malformed email is answered on the field, and a corrected one is sent with the message gone", async () => {
    mount(forgot());
    input("email").value = "ana";
    await submit();
    expect(errorOf("email")).toContain(MALFORMED);
    expect(send).not.toHaveBeenCalled();

    send.mockResolvedValueOnce({ kind: "rate-limited" });
    input("email").value = "ana@example.test";
    await submit();
    expect(send).toHaveBeenCalledWith("ana@example.test");
    expect(errorOf("email")).not.toContain(MALFORMED);

    // The server's failure goes when the next check stops the form.
    expect(container().textContent).toContain("Too many attempts.");
    input("email").value = "";
    await submit();
    expect(container().textContent).not.toContain("Too many attempts.");
  });

  const EDGE_SPACE = "Remove the space at the start or end.";
  // React tracks the value setter, so go through the prototype's to make the input event count as a change.
  const type = (name: string, value: string) =>
    act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input(name), value);
      input(name).dispatchEvent(new Event("input", { bubbles: true }));
    });

  it.each([
    ["sign-up", () => createElement(SignUp, { register: send, onRegistered() {}, onHaveLogin() {} })],
    ["forgot password, step 2", forgot],
  ])("%s: a password with a space at an end is answered on the password field once sent, and nothing goes out", async (name, form) => {
    mount(form());
    await type("email", "ana@example.test");
    if (name !== "sign-up") {
      await submit();
      await type("code", "123456");
    }
    await type("password", "Casa-Nova-2026!x ");
    expect(errorOf("password")).not.toContain(EDGE_SPACE); // a space mid-typing may be followed by another word

    // An earlier answer from the server, which the next refused send takes away.
    await type("password", "Casa-Nova-2026!x");
    send.mockResolvedValueOnce({ kind: "rate-limited" });
    await submit();
    expect(container().textContent).toContain("Too many attempts.");
    send.mockClear();

    await type("password", "Casa-Nova-2026!x ");
    await submit();
    expect(errorOf("password")).toContain(EDGE_SPACE);
    expect(input("password").getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(input("password"));
    expect(send).not.toHaveBeenCalled();
    expect(container().textContent).not.toContain("Too many attempts.");

    // It follows the field from here on.
    await type("password", "Casa Nova-2026!x");
    expect(errorOf("password")).not.toContain(EDGE_SPACE);
    await submit();
    expect(send).toHaveBeenCalledOnce();
  });

  it("sign-in sends a password with spaces at its ends as typed", async () => {
    mount(createElement(SignIn, { logIn: send, resend: send, onNeedsConfirm() {}, onNeedsSignUp() {}, onForgotPassword() {} }));
    input("email").value = "ana@example.test";
    input("password").value = " old password ";
    await submit();
    expect(send).toHaveBeenCalledWith("ana@example.test", " old password ");
  });
});
