// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { renderWithQueryClient, type Rendered } from "../../../shared/query/testing";
import type { CreateInviteResult } from "../api/api";

const createInvite = vi.fn<() => Promise<CreateInviteResult>>();
vi.mock("../api/api", () => ({ lookupInvite: vi.fn(), createInvite: () => createInvite() }));

const { useHomeInvite } = await import("./useHomeInvite");

function Probe({ residents }: { residents: number | null }) {
  const { invite } = useHomeInvite("h1", residents, true);
  return createElement("span", null, invite?.token ?? "none");
}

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
});
