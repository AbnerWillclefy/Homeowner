// @vitest-environment jsdom
import { act, createElement, Fragment, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { mountWithI18n } from "../../../shared/ui/testing";

const home = { id: "h1", name: "Casa", timezone: "UTC", allocationTime: "07:00" };
const shell = vi.hoisted(() => ({ state: {} as { kind: string; home?: { id: string } } }));
const pass = ({ children }: { children: ReactNode }) => createElement(Fragment, null, children);
vi.mock("../ShellContext", () => ({ useShell: () => ({ home: { state: shell.state, readMovedHome: async () => {} }, residents: { state: { kind: "failed" }, reload: () => {} } }) }));
vi.mock("../SessionProvider", () => ({ useSession: () => ({ recovered: "no", setRecovered: () => {} }) }));
vi.mock("../TabHeader", () => ({ TabHeader: () => createElement("h1", null, "Casa") }));
vi.mock("../../../shared/ui/PageLoading", () => ({ PageLoading: pass }));
vi.mock("../../../domains/home/components/HomeGate", () => ({ HomeGate: ({ children }: { children: (current: unknown) => ReactNode }) => children(home) }));
vi.mock("../../../domains/residents/components/ResidentsCard", () => ({ ResidentsCard: pass }));
vi.mock("../../../domains/home/components/HomeSettingsRow", () => ({ HomeSettingsRow: ({ onMoved }: { onMoved: () => void }) => createElement("button", { onClick: onMoved }) }));
vi.mock("../../../domains/chores/components/ChoresRow", () => ({ ChoresRow: () => null }));
vi.mock("../../../domains/residents/components/HistoryRow", () => ({ HistoryRow: () => null }));
vi.mock("../../../domains/home/components/LeaveHome", () => ({ LeaveHome: () => null }));
vi.mock("../../../domains/invite/components/InviteShare", () => ({ InviteShare: (props: { home: { id: string } }) => `invite:${props.home.id}[${Object.keys(props).join()}]` }));
const { HomePage } = await import("./HomePage");

describe("HomePage", () => {
  const { render, container } = mountWithI18n();

  const shows = (state: typeof shell.state) => {
    shell.state = state;
    render(createElement(HomePage));
    act(() => vi.runAllTimers());
  };

  it("after a refused write, focuses the heading once another Home is on screen and not while the old one still is", () => {
    const ready = { kind: "ready", home };
    shows(ready);
    act(() => container().querySelector("button")!.click());
    shows(ready);
    expect(document.activeElement).not.toBe(container().querySelector("h1"));
    shows({ kind: "ready", home: { ...home, id: "h2" } });
    expect(document.activeElement).toBe(container().querySelector("h1"));
  });

  it("offers the Invite when the Residents list failed, and leaves that failure for the Sheet to read", () => {
    shows({ kind: "ready", home });
    expect(container().textContent).toContain("invite:h1[home]");
  });
});
