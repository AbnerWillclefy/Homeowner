// @vitest-environment jsdom
import { act, createElement, type ComponentProps } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ShellContext } from "../../../app/components/ShellContext";
import { mountWithI18n } from "../../../shared/ui/testing";
import type { Home } from "../../home/api/api";

const hook = { invite: null, failed: null as "offline" | null, retry: vi.fn(), renew: vi.fn() };
vi.mock("../hooks/useHomeInvite", () => ({ useHomeInvite: () => hook }));
vi.mock("../../../shared/ui/useToast", () => ({ useToast: () => ({ show: () => {} }) }));
const { InviteShare } = await import("./InviteShare");

const reload = vi.fn();
type Shell = NonNullable<ComponentProps<typeof ShellContext.Provider>["value"]>;

describe("InviteShare", () => {
  const { render } = mountWithI18n();
  const button = (name: string) => [...document.querySelectorAll("button")].find((b) => b.textContent === name);
  const alert = () => document.querySelector('[role="alert"]');
  const open = (kind: "loading" | "failed") => {
    const shell = { residents: { state: { kind }, reload } } as unknown as Shell;
    render(createElement(ShellContext.Provider, { value: shell }, createElement(InviteShare, { home: { id: "h1", timezone: "UTC" } as Home })));
    act(() => document.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!.click());
  };

  beforeEach(() => {
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    hook.failed = null;
    hook.retry.mockClear();
    reload.mockClear();
    return () => vi.unstubAllGlobals();
  });

  it("a failed Residents list is the Sheet's failure, and Retry reads the list again", () => {
    open("failed");
    expect(alert()?.textContent).toContain("no Invite was made");
    expect(document.body.textContent).not.toContain("Creating the Invite link");
    act(() => button("Try again")!.click());
    expect(reload).toHaveBeenCalledTimes(1);
    expect(hook.retry).not.toHaveBeenCalled();
  });

  it("a failed create retries the create, not the list", () => {
    hook.failed = "offline";
    open("loading");
    act(() => button("Try again")!.click());
    expect(hook.retry).toHaveBeenCalledTimes(1);
    expect(reload).not.toHaveBeenCalled();
  });

  it("a loading list is not a failure", () => {
    open("loading");
    expect(alert()).toBeNull();
    expect(document.body.textContent).toContain("Creating the Invite link");
  });
});
