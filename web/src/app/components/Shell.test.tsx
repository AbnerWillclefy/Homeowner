// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { MemoryRouter } from "react-router";
import { renderWithQueryClient, type Rendered } from "../../shared/query/testing";
import type { JoinOutcome } from "../../domains/invite/hooks/useJoinInvite";

const show = vi.fn();
const clear = vi.fn();
const recordJoin = vi.fn();
const homeJoined = vi.fn();
vi.mock("../../shared/ui/useToast", () => ({ useToast: () => ({ show, dismiss: () => {} }) }));
vi.mock("../../shared/i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock("../../domains/invite/components/PendingInviteProvider", () => ({ useInvite: () => ({ token: "abc", clear }) }));
vi.mock("./SessionProvider", () => ({ useSession: () => ({ recordJoin, after: null, choosing: false }) }));
vi.mock("../../domains/home/api/queries", () => ({ homeJoined }));
vi.mock("../../domains/home/hooks/useHome", () => ({ useHome: () => ({ state: { kind: "loading" } }) }));
vi.mock("../../domains/residents/hooks/useResidents", () => ({ useResidents: () => ({}) }));
vi.mock("../../domains/profile/hooks/useMe", () => ({ useMe: () => ({}) }));
vi.mock("../../domains/ranks/hooks/useRank", () => ({ useRank: () => ({}) }));
vi.mock("../../domains/chores/hooks/useNoChores", () => ({ useNoChores: () => null }));
vi.mock("../../domains/ranks/components/RankUpHost", () => ({ RankUpHost: () => null }));
vi.mock("../../domains/startchoice/components/StartChoice", () => ({ StartChoice: () => null }));
vi.mock("./PageFrame", () => ({ PageFrame: () => null }));
// The join dialog, reduced to the two ways it can finish.
vi.mock("../../domains/invite/components/JoinInvite", () => ({
  JoinInvite: ({ onFinished }: { onFinished(outcome: JoinOutcome): void }) =>
    createElement(
      "div",
      null,
      (["joined", "already-here"] as const).map((outcome) =>
        createElement("button", { key: outcome, id: outcome, onClick: () => onFinished(outcome) }),
      ),
    ),
}));

const { Shell } = await import("./Shell");

describe("the Shell when a join ends", () => {
  let view: Rendered;
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => view.unmount());

  async function finish(outcome: JoinOutcome) {
    view = renderWithQueryClient(createElement(MemoryRouter, null, createElement(Shell)));
    // The join dialog is loaded on demand.
    await vi.waitFor(() => expect(view.container.querySelector(`#${outcome}`)).not.toBeNull());
    await act(async () => view.container.querySelector<HTMLButtonElement>(`#${outcome}`)!.click());
  }

  it("says already-here once, in a Toast, forgets the Invite and keeps no state", async () => {
    await finish("already-here");
    expect(show).toHaveBeenCalledExactlyOnceWith({ messageKey: "invite.alreadyHere", tone: "success" });
    expect(clear).toHaveBeenCalledOnce();
    expect(recordJoin).not.toHaveBeenCalled();
    expect(homeJoined).toHaveBeenCalledOnce();
  });

  it("records a join, with no Toast", async () => {
    await finish("joined");
    expect(recordJoin).toHaveBeenCalledExactlyOnceWith("joined");
    expect(show).not.toHaveBeenCalled();
    expect(homeJoined).toHaveBeenCalledOnce();
  });
});
