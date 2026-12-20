// @vitest-environment jsdom
import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestQueryClient, renderWithQueryClient, type Rendered } from "../../../shared/query/testing";
import type { RankResult } from "../api/api";

const getRank = vi.fn<() => Promise<RankResult>>();
vi.mock("../api/api", async (importOriginal) => ({ ...(await importOriginal<object>()), getRank: () => getRank() }));

const { rankKey } = await import("../api/queries");
const { useRank } = await import("./useRank");

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 5)));
const rank = (points: number) => ({ points, tier: "gold" as const, nextTier: "platinum" as const, toNextTier: 3000 - points, protectedUntil: null, seenTier: "gold" as const });

describe("useRank over the query cache", () => {
  let rendered: Rendered | undefined;
  let hook!: ReturnType<typeof useRank>;
  const Probe = ({ hasHome = true }: { hasHome?: boolean }) => {
    hook = useRank(hasHome);
    return null;
  };
  beforeEach(() => getRank.mockReset());
  afterEach(() => rendered?.unmount());

  it("is loading until the first answer, reads once, and again when the rank is invalidated", async () => {
    getRank.mockResolvedValue({ kind: "ok", rank: rank(1760) });
    const client = createTestQueryClient();
    rendered = renderWithQueryClient(createElement(Probe), client);
    expect(hook).toEqual({ rank: null, loading: true });
    await settle();
    expect(hook).toEqual({ rank: rank(1760), loading: false });
    expect(getRank).toHaveBeenCalledTimes(1);

    getRank.mockResolvedValue({ kind: "ok", rank: rank(1900) });
    await act(() => client.invalidateQueries({ queryKey: rankKey }));
    await settle();
    expect(getRank).toHaveBeenCalledTimes(2);
    expect(hook.rank?.points).toBe(1900);
  });

  it("does not read until there is a Home, then reads", async () => {
    getRank.mockResolvedValue({ kind: "ok", rank: rank(1760) });
    rendered = renderWithQueryClient(createElement(Probe, { hasHome: false }));
    await settle();
    expect(getRank).not.toHaveBeenCalled();
    expect(hook).toEqual({ rank: null, loading: false });

    rendered.rerender(createElement(Probe, { hasHome: true }));
    await settle();
    expect(getRank).toHaveBeenCalledTimes(1);
    expect(hook.rank).toEqual(rank(1760));
  });

  it("keeps a launch read that answered before the Shell mounted", async () => {
    const client = createTestQueryClient();
    client.setQueryData(rankKey, rank(1760));
    rendered = renderWithQueryClient(createElement(Probe), client);
    await settle();
    expect(getRank).not.toHaveBeenCalled();
    expect(hook).toEqual({ rank: rank(1760), loading: false });
  });

  it("ends loading on a failed first read, with no rank", async () => {
    getRank.mockResolvedValue({ kind: "error" });
    rendered = renderWithQueryClient(createElement(Probe));
    await settle();
    expect(hook).toEqual({ rank: null, loading: false });
  });
});
