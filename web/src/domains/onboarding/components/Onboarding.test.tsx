// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { MemoryRouter } from "react-router";
import { renderWithQueryClient, type Rendered } from "../../../shared/query/testing";
import type { JoinOutcome } from "../../invite/hooks/useJoinInvite";

const show = vi.fn();
const clear = vi.fn();
const recordJoin = vi.fn();
const homeJoined = vi.fn();
let onJoined: (outcome: JoinOutcome) => void;
vi.mock("../../../shared/ui/useToast", () => ({ useToast: () => ({ show, dismiss: () => {} }) }));
vi.mock("../../../shared/i18n", () => ({ useI18n: () => ({ t: (key: string) => key, locale: "en-US" }) }));
vi.mock("../../invite/components/PendingInviteProvider", () => ({ useInvite: () => ({ token: null, clear }) }));
vi.mock("../../../app/components/SessionProvider", () => ({ useSession: () => ({ recordJoin, steps: ["home"] }) }));
vi.mock("../../home/api/queries", () => ({ homeJoined }));
vi.mock("../../home/hooks/useHome", () => ({ useHome: () => ({ state: { kind: "none" } }), useHomeCreated: () => () => {} }));
vi.mock("../../profile/hooks/useProfile", () => ({ useProfile: () => ({ state: { kind: "loading" } }) }));
vi.mock("../hooks/useOnboardHome", () => ({
  useOnboardHome: (handlers: { onJoined: typeof onJoined }) => ((onJoined = handlers.onJoined), {}),
}));
// Nothing drawn: only what the screen does with the outcome is under test.
vi.mock("./OnboardingLayout", () => ({ OnboardingLayout: () => null }));

const { Onboarding } = await import("./Onboarding");

describe("onboarding when a pasted Invite link is dealt with", () => {
  let view: Rendered;
  beforeEach(() => {
    vi.clearAllMocks();
    view = renderWithQueryClient(
      createElement(MemoryRouter, null, createElement(Onboarding, { position: "home", onPosition: () => {} })),
    );
  });
  afterEach(() => view.unmount());

  it("says already-here at once, in a Toast, and keeps no state for later", () => {
    onJoined("already-here");
    expect(show).toHaveBeenCalledExactlyOnceWith({ messageKey: "invite.alreadyHere", tone: "success" });
    expect(clear).toHaveBeenCalledOnce();
    expect(recordJoin).not.toHaveBeenCalled();
    expect(homeJoined).toHaveBeenCalledOnce();
  });

  it("records a join, with no Toast", () => {
    onJoined("joined");
    expect(recordJoin).toHaveBeenCalledExactlyOnceWith("joined");
    expect(show).not.toHaveBeenCalled();
    expect(homeJoined).toHaveBeenCalledOnce();
  });
});
