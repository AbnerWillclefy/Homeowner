// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { renderWithQueryClient, type Rendered } from "../../../shared/query/testing";
import type { AcceptInviteResult } from "../../invite/api/api";
import type { JoinOutcome } from "../../invite/hooks/useJoinInvite";

const acceptInvite = vi.fn<(token: string, confirmLeave: boolean) => Promise<AcceptInviteResult>>();
const set = vi.fn<(token: string) => void>();
vi.mock("../../invite/api/api", () => ({ acceptInvite: (token: string, confirmLeave: boolean) => acceptInvite(token, confirmLeave) }));
vi.mock("../../invite/components/PendingInviteProvider", () => ({ useInvite: () => ({ token: null, set, clear: () => {} }) }));

const { useOnboardHome } = await import("./useOnboardHome");

const onJoined = vi.fn<(outcome: JoinOutcome) => void>();
function Probe() {
  const form = useOnboardHome({ onSaved: () => {}, onRecovered: () => {}, onJoined });
  return createElement(
    "div",
    null,
    createElement("button", { id: "paste", onClick: () => (form.setMode("join"), form.changeLink("abc123")) }),
    createElement("button", { id: "submit", onClick: form.submit }),
  );
}

describe("Continue with a pasted Invite link", () => {
  let view: Rendered;
  afterEach(() => view.unmount());

  async function submit(result: AcceptInviteResult) {
    vi.clearAllMocks();
    acceptInvite.mockResolvedValue(result);
    view = renderWithQueryClient(createElement(Probe));
    await act(async () => view.container.querySelector<HTMLButtonElement>("#paste")!.click());
    await act(async () => view.container.querySelector<HTMLButtonElement>("#submit")!.click());
  }

  it("hands a would-leave to the join dialog, which asks before the Home is left", async () => {
    await submit({ kind: "would-leave" });
    expect(acceptInvite).toHaveBeenCalledExactlyOnceWith("abc123", false);
    expect(set).toHaveBeenCalledExactlyOnceWith("abc123");
    expect(onJoined).not.toHaveBeenCalled();
  });

  it("finishes a join already made, without the dialog", async () => {
    await submit({ kind: "already-here" });
    expect(onJoined).toHaveBeenCalledExactlyOnceWith("already-here");
    expect(set).not.toHaveBeenCalled();
  });
});
