// @vitest-environment jsdom
import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithQueryClient, type Rendered } from "../../shared/query/testing";
import { browserSession } from "../../domains/auth/logic/browserSession";

const clear = vi.fn();
vi.mock("../../domains/onboarding/hooks/useOnboarding", () => ({ useOnboarding: () => ({ state: { kind: "loading" } }) }));
vi.mock("../../domains/push/hooks/usePush", () => ({ usePush: () => ({ markPageSettled: () => {} }) }));
vi.mock("../../domains/invite/components/PendingInviteProvider", () => ({ useInvite: () => ({ clear }) }));
const { SessionProvider, useSession } = await import("./SessionProvider");

let session: ReturnType<typeof useSession>;
function Probe() {
  session = useSession();
  return null;
}

let view: Rendered;
afterEach(() => {
  view.unmount();
  localStorage.clear();
});

const signedInAs = (sub: string) =>
  browserSession.save({ idToken: `h.${btoa(JSON.stringify({ sub }))}.s`, refreshToken: "r", expiresAt: 1 });
const launch = () => {
  view = renderWithQueryClient(createElement(SessionProvider, null, createElement(Probe)));
};
const reload = () => {
  view.unmount();
  launch();
};

describe("the pending start choice", () => {
  beforeEach(() => {
    signedInAs("user-1");
    launch();
    act(() => session.onHomeFinished(null));
  });

  it("is still due after a reload", () => {
    reload();
    expect(session.startChoice).not.toBeNull();
  });

  it("is not another User's", () => {
    signedInAs("user-2");
    reload();
    expect(session.startChoice).toBeNull();
  });

  it("does not come back once answered", () => {
    act(() => session.decide());
    reload();
    expect(session.startChoice).toBeNull();
  });

  it("goes with the Home the Resident leaves", () => {
    act(() => session.setLeftHome({ name: "Casa A" }));
    reload();
    expect(session.startChoice).toBeNull();
  });

  it("is kept while the line about the Home left is only cleared", () => {
    act(() => session.setLeftHome(null));
    expect(session.startChoice).not.toBeNull();
  });
});

describe("a join", () => {
  it("makes the start choice due even if the app reloads on the rating page", () => {
    signedInAs("user-1");
    launch();
    act(() => session.recordJoin());
    reload();
    expect(session.startChoice).not.toBeNull();
  });
});

describe("recordJoin", () => {
  it("forgets the Invite and the Home left, and puts the rating next", () => {
    view = renderWithQueryClient(createElement(SessionProvider, null, createElement(Probe)));
    act(() => session.setLeftHome({ name: "Casa A" }));
    const stepsBefore = session.steps;

    act(() => session.recordJoin());

    expect(clear).toHaveBeenCalledOnce();
    expect(session.after).toBe("rating");
    expect(session.leftHome).toBeNull();
    expect(session.steps).not.toEqual(stepsBefore);
  });
});
