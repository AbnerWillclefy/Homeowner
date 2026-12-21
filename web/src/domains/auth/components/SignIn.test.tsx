// @vitest-environment jsdom
import { act, createElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { mountWithI18n } from "../../../shared/ui/testing";
import { ThemeContext } from "../../../shared/theme/context";
import { SignIn } from "./SignIn";

describe("SignIn", () => {
  const { render, container } = mountWithI18n();

  it("hands the typed email to onForgotPassword", async () => {
    const onForgotPassword = vi.fn();
    render(
      createElement(
        ThemeContext.Provider,
        { value: { choice: "system", applied: "dark", setChoice: vi.fn() } },
        createElement(SignIn, { logIn: vi.fn(), resend: vi.fn(), onNeedsConfirm() {}, onNeedsSignUp() {}, onForgotPassword }),
      ),
    );
    container().querySelector<HTMLInputElement>('input[name="email"]')!.value = " ana@example.test ";
    const link = [...container().querySelectorAll("button")].find((b) => b.textContent === "Forgot password")!;
    await act(async () => link.click());
    expect(onForgotPassword).toHaveBeenCalledWith("ana@example.test");
  });
});
