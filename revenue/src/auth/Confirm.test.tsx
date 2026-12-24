import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderApp } from "../testing";
import { Confirm } from "./Confirm";
import { stubCognito } from "./fakeCognito";

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

const show = (locale: "pt-BR" | "en" = "en", handlers: { onConfirmed?: () => void; onBack?: () => void } = {}) =>
  renderApp(<Confirm email="ana@exemplo.com" onConfirmed={handlers.onConfirmed ?? (() => {})} onBack={handlers.onBack ?? (() => {})} />, { locale, signedIn: false });

async function submit(code = "193 027") {
  await userEvent.type(screen.getByLabelText("Code"), code);
  await userEvent.click(screen.getByRole("button", { name: "Confirm" }));
}

describe("Confirm", () => {
  it("confirms the digits of the code and moves on", async () => {
    const { sent } = stubCognito({});
    const onConfirmed = vi.fn();
    show("en", { onConfirmed });
    await submit();
    expect(sent("ConfirmSignUp")).toEqual([{ ClientId: "testclientid", Username: "ana@exemplo.com", ConfirmationCode: "193027" }]);
    await vi.waitFor(() => expect(onConfirmed).toHaveBeenCalled());
  });

  it.each([
    ["CodeMismatchException", "That code is wrong. Check your email and try again."],
    ["ExpiredCodeException", "The code expired. Ask for another."],
    ["LimitExceededException", "Too many attempts. Wait a few minutes and try again."],
    ["SomethingNew", "Could not confirm. Try again."],
  ])("shows its own message for %s", async (type, message) => {
    stubCognito({ ConfirmSignUp: { type } });
    const onConfirmed = vi.fn();
    show("en", { onConfirmed });
    await submit();
    expect((await screen.findByRole("alert")).textContent).toBe(message);
    expect(onConfirmed).not.toHaveBeenCalled();
  });

  it("offers another code after an expired one, and says it was sent", async () => {
    const { sent } = stubCognito({ ConfirmSignUp: { type: "ExpiredCodeException" } });
    show();
    await submit();
    await screen.findByRole("alert");
    await userEvent.click(screen.getByRole("button", { name: "Send another code" }));
    expect(sent("ResendConfirmationCode")).toEqual([{ ClientId: "testclientid", Username: "ana@exemplo.com" }]);
    expect((await screen.findByRole("status")).textContent).toBe("We sent another code. Check your spam too.");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("tells the User to check spam, naming the email", () => {
    show("pt-BR");
    expect(screen.getByText("Mandamos um código de 6 dígitos para ana@exemplo.com. Não achou? Olhe no spam.")).toBeTruthy();
  });

  it("sends one request for a double tap", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const fetchMock = vi.fn(async () => {
      await gate;
      return new Response("{}");
    });
    vi.stubGlobal("fetch", fetchMock);
    show();
    await userEvent.type(screen.getByLabelText("Code"), "193027");
    const button = screen.getByRole("button", { name: "Confirm" });
    await userEvent.click(button);
    await userEvent.click(button);
    release();
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  });

  it("spins only Send another code while it runs, which keeps the focus", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    vi.stubGlobal("fetch", vi.fn(async () => {
      await gate;
      return new Response("{}");
    }));
    show();
    const resend = screen.getByRole("button", { name: "Send another code" }) as HTMLButtonElement;
    await userEvent.click(resend);
    expect(resend.disabled).toBe(false);
    expect(resend.getAttribute("aria-busy")).toBe("true");
    const confirm = screen.getByRole("button", { name: "Confirm" }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    expect(confirm.getAttribute("aria-busy")).toBeNull();
    release();
    await screen.findByRole("status");
  });

  it("goes back, with focus on the heading", async () => {
    const onBack = vi.fn();
    show("pt-BR", { onBack });
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1, name: "Confira seu e-mail" }));
    await userEvent.click(screen.getByRole("button", { name: "Voltar" }));
    expect(onBack).toHaveBeenCalled();
  });

  it.each(["pt-BR", "en"] as const)("has no axe violations in %s", async (locale) => {
    show(locale);
    const { violations } = await axe.run(document.body, { rules: { "color-contrast": { enabled: false } } });
    expect(violations.map((v) => v.id)).toEqual([]);
  });
});
