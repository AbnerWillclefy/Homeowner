// @vitest-environment jsdom
import { act, createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithQueryClient, type Rendered } from "../../shared/query/testing";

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
afterEach(() => view.unmount());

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
