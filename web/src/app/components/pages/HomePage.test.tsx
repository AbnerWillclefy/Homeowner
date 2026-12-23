// @vitest-environment jsdom
import { createElement, Fragment, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { mountWithI18n } from "../../../shared/ui/testing";

const home = { id: "h1", name: "Casa", timezone: "UTC", allocationTime: "07:00" };
const pass = ({ children }: { children: ReactNode }) => createElement(Fragment, null, children);
vi.mock("../ShellContext", () => ({ useShell: () => ({ home: {}, residents: { state: { kind: "failed" }, reload: () => {} } }) }));
vi.mock("../SessionProvider", () => ({ useSession: () => ({ recovered: "no" }) }));
vi.mock("../TabHeader", () => ({ TabHeader: () => null }));
vi.mock("../../../shared/ui/PageLoading", () => ({ PageLoading: pass }));
vi.mock("../../../domains/home/components/HomeGate", () => ({ HomeGate: ({ children }: { children: (current: unknown) => ReactNode }) => children(home) }));
vi.mock("../../../domains/residents/components/ResidentsCard", () => ({ ResidentsCard: pass }));
vi.mock("../../../domains/home/components/HomeSettingsRow", () => ({ HomeSettingsRow: () => null }));
vi.mock("../../../domains/chores/components/ChoresRow", () => ({ ChoresRow: () => null }));
vi.mock("../../../domains/residents/components/HistoryRow", () => ({ HistoryRow: () => null }));
vi.mock("../../../domains/home/components/LeaveHome", () => ({ LeaveHome: () => null }));
vi.mock("../../../domains/invite/components/InviteShare", () => ({ InviteShare: (props: { home: { id: string } }) => `invite:${props.home.id}[${Object.keys(props).join()}]` }));
const { HomePage } = await import("./HomePage");

describe("HomePage", () => {
  const { render, container } = mountWithI18n();

  it("offers the Invite when the Residents list failed, and leaves that failure for the Sheet to read", () => {
    render(createElement(HomePage));
    expect(container().textContent).toContain("invite:h1[home]");
  });
});
