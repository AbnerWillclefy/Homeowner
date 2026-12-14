// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, createElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { mountWithI18n } from "../../../shared/ui/testing";
import { lookupInvite, type LookupInviteResult } from "../api/api";
import { SignedOutInvite } from "./SignedOutInvite";

vi.mock("../api/api", () => ({ lookupInvite: vi.fn() }));

// Each state of the signed-out Invite screen has exactly one h1, which holds focus (the layout moves it on a new step).
describe("SignedOutInvite", () => {
  const { render, container } = mountWithI18n();
  // The test clock is fake, and the query cache notifies on a timer.
  const settle = () => act(async () => void (await vi.advanceTimersByTimeAsync(10)));
  const heading = () => container().querySelector("h1");

  async function show(result: LookupInviteResult | Promise<LookupInviteResult>) {
    vi.mocked(lookupInvite).mockReturnValue(Promise.resolve(result));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const props = { token: "abc", onCreateAccount: vi.fn(), onHaveLogin: vi.fn(), onDismiss: vi.fn() };
    render(createElement(QueryClientProvider, { client }, createElement(SignedOutInvite, props)));
    await settle();
    return props;
  }

  it("has one h1 in the checking state, and focus on it", () => {
    vi.mocked(lookupInvite).mockReturnValue(new Promise(() => {}));
    render(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(SignedOutInvite, { token: "abc", onCreateAccount() {}, onHaveLogin() {}, onDismiss() {} })));
    expect(container().querySelectorAll("h1")).toHaveLength(1);
    expect(heading()?.textContent).toBe("Checking your Invite...");
    expect(document.activeElement).toBe(heading());
  });

  it("moves focus to the new h1 when the check ends in a valid Invite", async () => {
    let resolve!: (result: LookupInviteResult) => void;
    vi.mocked(lookupInvite).mockReturnValue(new Promise((r) => (resolve = r)));
    render(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(SignedOutInvite, { token: "abc", onCreateAccount() {}, onHaveLogin() {}, onDismiss() {} })));
    const checking = heading();
    expect(document.activeElement).toBe(checking);
    resolve({ kind: "valid", expiresAt: "2030-01-22T03:00:00Z" });
    await settle();
    expect(container().querySelectorAll("h1")).toHaveLength(1);
    expect(heading()?.textContent).not.toBe("Checking your Invite...");
    expect(document.activeElement).toBe(heading());
  });

  it("has one h1 for a valid Invite, with the expiry line and both buttons", async () => {
    const props = await show({ kind: "valid", expiresAt: "2030-01-22T03:00:00Z" });
    expect(container().querySelectorAll("h1")).toHaveLength(1);
    expect(container().textContent).toContain("Valid until");
    const buttons = [...container().querySelectorAll("button")];
    act(() => buttons[0]!.click());
    act(() => buttons[1]!.click());
    expect(props.onCreateAccount).toHaveBeenCalledOnce();
    expect(props.onHaveLogin).toHaveBeenCalledOnce();
  });

  it("has one h1 for a dead link, with its explanation as an alert and a way on", async () => {
    const props = await show({ kind: "not-found" });
    expect(container().querySelectorAll("h1")).toHaveLength(1);
    expect(heading()?.textContent).toBe("This Invite no longer works");
    expect(container().querySelector('[role="alert"]')?.textContent).toContain("not valid");
    act(() => container().querySelector("button")!.click());
    expect(props.onDismiss).toHaveBeenCalledOnce();
  });

  it("has one h1 when the check failed, with a note and no expiry line", async () => {
    await show({ kind: "error" });
    expect(container().querySelectorAll("h1")).toHaveLength(1);
    expect(container().querySelector('[role="status"]')).not.toBeNull();
    expect(container().textContent).not.toContain("Valid until");
  });
});
