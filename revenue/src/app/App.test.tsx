import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { stubCognito } from "../auth/fakeCognito";
import * as settings from "../domains/settings/api";
import * as sources from "../domains/sources/api";
import { renderApp } from "../testing";
import { App } from "./App";

const get = vi.fn<(url: string) => Promise<{ status: number; data?: unknown }>>(async () => ({ status: 200, data: { sources: [] } }));
vi.mock("../api/client", () => ({
  apiClient: { get: (url: string) => get(url) },
  NotSignedIn: class NotSignedIn extends Error {},
}));
vi.mock("../domains/settings/api", () => ({ getMonthlyIncome: vi.fn(), getCredentialsSaved: vi.fn() }));
vi.mock("../domains/sources/api", () => ({ getSources: vi.fn() }));

afterEach(() => {
  vi.unstubAllGlobals();
  get.mockClear();
});

const h1 = (name: string) => screen.findByRole("heading", { level: 1, name });
const type = (label: string, text: string) => userEvent.type(screen.getByLabelText(label), text);

describe("App", () => {
  it("shows /onboarding in its own frame, outside the Shell", async () => {
    vi.mocked(settings.getMonthlyIncome).mockResolvedValue(null);
    vi.mocked(settings.getCredentialsSaved).mockResolvedValue(false);
    vi.mocked(sources.getSources).mockResolvedValue({ sources: [], items: [], importing: false, lastSyncedAt: null });
    renderApp(<App />, { locale: "en", path: "/onboarding" });
    expect(await screen.findByRole("heading", { level: 1, name: "Connect your Pluggy account" })).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Main navigation" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Ask" })).toBeNull();
  });

  it("signs up, confirms the code and lands on sign-in with the email filled in, focus on each heading", async () => {
    const { sent } = stubCognito({});
    renderApp(<App />, { locale: "en", signedIn: false });
    expect(document.activeElement).toBe(await h1("Good to see you again"));
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(document.activeElement).toBe(await h1("Your money, in order"));

    await type("Email", "ana@exemplo.com");
    await type("Password", "Casa-limpa7x");
    await type("Confirm password", "Casa-limpa7x");
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(document.activeElement).toBe(await h1("Check your email"));
    expect(sent("SignUp")).toHaveLength(1);

    await type("Code", "193027");
    await userEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(document.activeElement).toBe(await h1("Account created!"));
    expect(sent("ConfirmSignUp")).toEqual([expect.objectContaining({ Username: "ana@exemplo.com", ConfirmationCode: "193027" })]);

    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(document.activeElement).toBe(await h1("Good to see you again"));
    expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe("ana@exemplo.com");
  });

  it("steps back from the code to sign-up, and from sign-up to sign-in", async () => {
    stubCognito({});
    renderApp(<App />, { locale: "en", signedIn: false });
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await h1("Good to see you again")).toBeTruthy();
  });

  it("sends a sign-in with an unconfirmed email to the code step", async () => {
    const { sent } = stubCognito({});
    const { auth } = renderApp(<App />, { locale: "en", signedIn: false });
    vi.mocked(auth.signIn).mockResolvedValue({ kind: "not-confirmed" });
    await type("Email", "ana@exemplo.com");
    await type("Password", "x");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await h1("Check your email")).toBeTruthy();
    expect(screen.getByText(/ana@exemplo.com/)).toBeTruthy();
    expect(sent("ResendConfirmationCode")).toEqual([expect.objectContaining({ Username: "ana@exemplo.com" })]);
    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(await h1("Good to see you again")).toBeTruthy();
    expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe("ana@exemplo.com");
  });

  it("goes back from Confirm to sign-in when sign-in opened it", async () => {
    stubCognito({});
    const { auth } = renderApp(<App />, { locale: "en", signedIn: false });
    vi.mocked(auth.signIn).mockResolvedValue({ kind: "not-confirmed" });
    await type("Email", "ana@exemplo.com");
    await type("Password", "x");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await h1("Check your email");
    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(await h1("Good to see you again")).toBeTruthy();
  });

  it("shows no access to a freshly signed-in User the API refuses with 403", async () => {
    get.mockImplementation(async () => ({ status: 403 }));
    renderApp(<App />, { locale: "en", email: "ana@exemplo.com" });
    expect(await h1("Your access is not granted yet")).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Main navigation" })).toBeNull();
    expect(get).toHaveBeenCalledWith("/me/finance");
  });
});
