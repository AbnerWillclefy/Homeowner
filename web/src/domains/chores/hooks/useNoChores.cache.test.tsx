// @vitest-environment jsdom
import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestQueryClient, renderWithQueryClient, type Rendered } from "../../../shared/query/testing";
import { chore } from "../testing/fixtures";

const { listChores } = vi.hoisted(() => ({ listChores: vi.fn() }));
vi.mock("../api/api", () => ({ listChores }));

const { useNoChores } = await import("./useNoChores");
const { choresKey } = await import("../api/queries");

let seen: (boolean | null)[];
let view: Rendered | null = null;
function Probe({ asked }: { asked: boolean }) {
  seen.push(useNoChores(asked));
  return null;
}
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 5)));
const show = async (asked = true) => {
  view = renderWithQueryClient(createElement(Probe, { asked }), createTestQueryClient());
  await settle();
  return view;
};

beforeEach(() => {
  seen = [];
  listChores.mockReset();
});
afterEach(() => {
  view?.unmount();
  view = null;
});

describe("useNoChores", () => {
  it("reads nothing and answers no when not asked", async () => {
    await show(false);
    expect(listChores).not.toHaveBeenCalled();
    expect(seen.at(-1)).toBe(false);
  });

  it("is null while the first read is out", async () => {
    listChores.mockReturnValue(new Promise(() => {}));
    await show();
    expect(seen.at(-1)).toBeNull();
  });

  it("says yes for an empty list, and never says no before it", async () => {
    listChores.mockResolvedValue({ kind: "ok", chores: [] });
    await show();
    expect(seen.at(-1)).toBe(true);
    expect(seen).not.toContain(false);
  });

  it("says no for a Home with a Chore", async () => {
    listChores.mockResolvedValue({ kind: "ok", chores: [chore("chore-1", "Wash")] });
    await show();
    expect(seen.at(-1)).toBe(false);
  });

  it("says no after a failed read, and stays no while it is read again", async () => {
    listChores.mockResolvedValueOnce({ kind: "error" });
    const { client } = await show();
    expect(seen.at(-1)).toBe(false);

    listChores.mockReturnValue(new Promise(() => {}));
    seen = [];
    act(() => void client.refetchQueries({ queryKey: choresKey }));
    await settle();
    expect(listChores).toHaveBeenCalledTimes(2);
    expect(seen).not.toContain(null);
  });
});
