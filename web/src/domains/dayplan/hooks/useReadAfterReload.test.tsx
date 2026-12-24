// @vitest-environment jsdom
import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestQueryClient, renderWithQueryClient, type Rendered } from "../../../shared/query/testing";
import { rankKey } from "../../ranks/api/queries";
import { dayPlanKey } from "../api/queries";
import { hasLeftWrite, noteLeftWrite } from "../logic/leftWrite";
import { useReadAfterReload } from "./useReadAfterReload";

let rendered: Rendered | undefined;
const Probe = () => {
  useReadAfterReload();
  return null;
};
function mount() {
  const client = createTestQueryClient();
  const invalidate = vi.spyOn(client, "invalidateQueries");
  rendered = renderWithQueryClient(createElement(Probe), client);
  return () => invalidate.mock.calls.map(([filter]) => filter?.queryKey);
}
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  rendered?.unmount();
  sessionStorage.clear();
  vi.useRealTimers();
});

describe("useReadAfterReload", () => {
  it("reads nothing again on an ordinary load", async () => {
    const read = mount();
    await wait(10_000);
    expect(read()).toEqual([]);
  });

  it("reads the plan and the rank twice after a write was left behind, then forgets it", async () => {
    noteLeftWrite();
    const read = mount();
    await wait(999);
    expect(read()).toEqual([]);
    await wait(1);
    expect(read()).toEqual([dayPlanKey, rankKey]);
    expect(hasLeftWrite()).toBe(true);
    await wait(4_000);
    expect(read()).toEqual([dayPlanKey, rankKey, dayPlanKey, rankKey]);
    expect(hasLeftWrite()).toBe(false);
  });

  it("keeps the note when Today is left before the last read, for the next visit", async () => {
    noteLeftWrite();
    mount();
    await wait(2_000);
    rendered!.unmount();
    rendered = undefined;
    await wait(10_000);
    expect(hasLeftWrite()).toBe(true);
  });
});
