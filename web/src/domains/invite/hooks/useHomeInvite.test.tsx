// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { renderWithQueryClient, type Rendered } from "../../../shared/query/testing";
import type { CreateInviteResult } from "../api/api";

const createInvite = vi.fn<(replaces?: string) => Promise<CreateInviteResult>>();
vi.mock("../api/api", () => ({ lookupInvite: vi.fn(), createInvite: (replaces?: string) => createInvite(replaces) }));

const { useHomeInvite } = await import("./useHomeInvite");

let renewResult: Promise<string | null> = Promise.resolve(null);
function Probe({ residents }: { residents: number | null }) {
  const { invite, renew } = useHomeInvite("h1", residents, true);
  return createElement("button", { onClick: () => void (renewResult = renew()) }, invite?.token ?? "none");
}
const ok = (token: string) => ({ kind: "ok" as const, token, expiresAt: new Date(Date.now() + 86_400_000).toISOString() });

describe("useHomeInvite", () => {
  let view: Rendered;
  afterEach(() => view.unmount());

  it("makes no Invite while the Residents count is unknown, then one once it is", async () => {
    createInvite.mockReset();
    createInvite.mockResolvedValue({ kind: "ok", token: "tok", expiresAt: new Date(Date.now() + 86_400_000).toISOString() });
    view = renderWithQueryClient(createElement(Probe, { residents: null }));
    await act(async () => {});
    expect(createInvite).not.toHaveBeenCalled();

    view.rerender(createElement(Probe, { residents: 2 }));
    await act(async () => {
      await vi.waitFor(() => expect(view.container.textContent).toBe("tok"));
    });
    expect(createInvite).toHaveBeenCalledTimes(1);
  });

  it("renew sends the current token, and the hook then returns the new Invite", async () => {
    createInvite.mockReset();
    createInvite.mockResolvedValueOnce(ok("first")).mockResolvedValueOnce(ok("second"));
    view = renderWithQueryClient(createElement(Probe, { residents: 2 }));
    await act(async () => {
      await vi.waitFor(() => expect(view.container.textContent).toBe("first"));
    });
    expect(createInvite).toHaveBeenLastCalledWith(undefined);

    await act(async () => void view.container.querySelector("button")!.click());
    expect(createInvite).toHaveBeenLastCalledWith("first");
    expect(await renewResult).toBeNull();
    await act(async () => {
      await vi.waitFor(() => expect(view.container.textContent).toBe("second"));
    });
    expect(createInvite).toHaveBeenCalledTimes(2);
  });

  it("a failed renew keeps the old Invite and returns the reason", async () => {
    createInvite.mockReset();
    createInvite.mockResolvedValueOnce(ok("first")).mockResolvedValueOnce({ kind: "offline" });
    view = renderWithQueryClient(createElement(Probe, { residents: 2 }));
    await act(async () => {
      await vi.waitFor(() => expect(view.container.textContent).toBe("first"));
    });
    await act(async () => void view.container.querySelector("button")!.click());
    expect(await renewResult).toBe("offline");
    expect(view.container.textContent).toBe("first");
  });
});
