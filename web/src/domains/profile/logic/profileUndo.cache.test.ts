// @vitest-environment jsdom
import { act, createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTestQueryClient, renderWithQueryClient, type Rendered } from "../../../shared/query/testing";
import { undoHarness } from "../../../shared/undo/testing";
import { updateCached } from "../../../shared/query/cacheUpdate";
import type { Preference, Profile, WriteResult } from "../api/api";
import { categoriesKey, demandsKey, profileKey } from "../api/queries";
import type { useProfile as UseProfile } from "../hooks/useProfile";
import { withBaseline } from "./changes";
import { performChange } from "./performChange";

const putBaseline = vi.fn<(body: Record<string, number | null>) => Promise<WriteResult>>();
const setRestriction = vi.fn<(demand: string, restricted: boolean) => Promise<WriteResult>>();
const putPreference = vi.fn<(category: string, preference: Preference) => Promise<WriteResult>>();
vi.mock("../api/api", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  putBaseline: (body: Record<string, number | null>) => putBaseline(body),
  putPreference: (category: string, preference: Preference) => putPreference(category, preference),
  setRestriction: (demand: string, restricted: boolean) => setRestriction(demand, restricted),
}));
const { useProfile } = await import("../hooks/useProfile");

const SEED: Profile = {
  baseline: { sunday: null, monday: 3, tuesday: 5, wednesday: null, thursday: null, friday: null, saturday: null },
  preferences: {},
  restrictions: [],
  away: null,
};

/** A change wired the way useProfile wires it: apply and revert write the cache, one field each. */
function setup() {
  const client = createTestQueryClient();
  client.setQueryData(profileKey, SEED);
  const inFlight = new Set<string>();
  const read = () => client.getQueryData(profileKey) as Profile;
  const baseline = (day: "monday" | "tuesday", points: number | null, send: () => Promise<WriteResult>) => {
    const before = read().baseline[day] ?? null;
    return performChange(inFlight, {
      key: `baseline:${day}`,
      apply: () => updateCached(client, profileKey, (p: Profile) => withBaseline(p, day, points)),
      revert: () => updateCached(client, profileKey, (p: Profile) => withBaseline(p, day, before)),
      send,
      onSaved: () => undefined,
      onFailed: () => undefined,
    });
  };
  return { baseline, read };
}

describe("a profile change over the cache", () => {
  it("shows at once and is kept when the write is saved", async () => {
    const { baseline, read } = setup();
    let finish!: (r: WriteResult) => void;
    const done = baseline("monday", 8, () => new Promise<WriteResult>((r) => (finish = r)));
    expect(read().baseline.monday).toBe(8);
    finish({ kind: "ok" });
    await done;
    expect(read().baseline.monday).toBe(8);
  });

  it("goes back to the seed for that field when the write fails offline", async () => {
    const { baseline, read } = setup();
    await baseline("monday", 8, () => Promise.resolve({ kind: "offline" }));
    expect(read()).toEqual(SEED);
  });

  it("keeps a second change made to another field while the first is in flight", async () => {
    const { baseline, read } = setup();
    let fail!: (r: WriteResult) => void;
    const first = baseline("monday", 8, () => new Promise<WriteResult>((r) => (fail = r)));
    await baseline("tuesday", 1, () => Promise.resolve({ kind: "ok" }));
    fail({ kind: "offline" });
    await first;
    expect(read()).toEqual({ ...SEED, baseline: { ...SEED.baseline, monday: 3, tuesday: 1 } });
  });
});

describe("Desfazer on a profile change", () => {
  let rendered: Rendered | undefined;
  afterEach(() => rendered?.unmount());

  function mount() {
    const undo = undoHarness();
    const client = createTestQueryClient();
    client.setQueryData(profileKey, SEED);
    client.setQueryData(categoriesKey, ["kitchen"]);
    client.setQueryData(demandsKey, ["heights"]);
    let hook!: ReturnType<typeof UseProfile>;
    const Probe = () => {
      hook = useProfile();
      return null;
    };
    rendered = renderWithQueryClient(undo.wrap(createElement(Probe)), client);
    const read = () => client.getQueryData(profileKey) as Profile;
    return { undo, read, hook: () => hook };
  }
  const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 5)));

  it("writes the previous value for that control only, leaving another control's later change", async () => {
    putBaseline.mockReset().mockResolvedValue({ kind: "ok" });
    const { undo, read, hook } = mount();
    await settle();
    await act(async () => hook().setBaseline("monday", 8));
    await act(async () => hook().setBaseline("tuesday", 4));
    expect(read().baseline).toMatchObject({ monday: 8, tuesday: 4 });

    // The Toast on screen is the last change's (tuesday): Desfazer sends tuesday's old value, monday stays.
    await act(async () => undo.undo(undo.toasts.length - 1));
    expect(putBaseline).toHaveBeenLastCalledWith({ tuesday: 5 });
    expect(read().baseline).toMatchObject({ monday: 8, tuesday: 5 });
  });

  it("sets all seven days with one PUT, and Desfazer writes the seven old values back", async () => {
    putBaseline.mockReset().mockResolvedValue({ kind: "ok" });
    const { undo, read, hook } = mount();
    await settle();
    await act(async () => hook().setBaselineAll(14));
    expect(putBaseline).toHaveBeenCalledTimes(1);
    expect(putBaseline).toHaveBeenLastCalledWith({ sunday: 14, monday: 14, tuesday: 14, wednesday: 14, thursday: 14, friday: 14, saturday: 14 });
    expect(Object.values(read().baseline)).toEqual([14, 14, 14, 14, 14, 14, 14]);

    await act(async () => undo.undo(undo.toasts.length - 1));
    expect(putBaseline).toHaveBeenCalledTimes(2);
    expect(putBaseline).toHaveBeenLastCalledWith(SEED.baseline);
    expect(read().baseline).toEqual(SEED.baseline);
  });

  it("puts all seven days back when the one write fails", async () => {
    putBaseline.mockReset().mockResolvedValue({ kind: "error" });
    const { read, hook } = mount();
    await settle();
    await act(async () => hook().setBaselineAll(14));
    expect(read().baseline).toEqual(SEED.baseline);
  });

  it("keeps a day changed meanwhile when the all-days write fails", async () => {
    let fail!: (r: WriteResult) => void;
    putBaseline.mockReset().mockImplementationOnce(() => new Promise<WriteResult>((r) => (fail = r))).mockResolvedValue({ kind: "ok" });
    const { read, hook } = mount();
    await settle();
    await act(async () => void hook().setBaselineAll(14));
    await act(async () => hook().setBaseline("tuesday", 2));
    await act(async () => fail({ kind: "error" }));
    expect(read().baseline).toEqual({ ...SEED.baseline, tuesday: 2 });
  });

  it("says the Responsibilities do not come back when a Restriction is added, and removes it on Desfazer", async () => {
    setRestriction.mockReset().mockResolvedValue({ kind: "ok" });
    const { undo, read, hook } = mount();
    await settle();
    await act(async () => hook().setRestricted("heights", true));
    expect(undo.toasts.at(-1)!.request.messageKey).toBe("profile.restriction.added");
    await act(async () => undo.undo(undo.toasts.length - 1));
    expect(setRestriction).toHaveBeenLastCalledWith("heights", false);
    expect(read().restrictions).toEqual([]);
  });

  it("keeps the old value and shows an error when the write fails", async () => {
    putBaseline.mockReset().mockResolvedValue({ kind: "offline" });
    const { undo, read, hook } = mount();
    await settle();
    await act(async () => hook().setBaseline("monday", 8));
    expect(read().baseline.monday).toBe(3);
    expect(undo.toasts.at(-1)!.request).toMatchObject({ messageKey: "profile.saveFailed", tone: "error" });
  });

  /** Every PUT stays held until the test answers it, in the order sent. */
  async function mountTaps() {
    const answers: ((r: WriteResult) => void)[] = [];
    putPreference.mockReset().mockImplementation(() => new Promise<WriteResult>((resolve) => answers.push(resolve)));
    const mounted = mount();
    await settle();
    const tap = async (preference: Preference) => {
      await act(async () => mounted.hook().setPreference("kitchen", preference));
      await settle();
    };
    const answer = async (kind: "ok" | "error" = "ok") => {
      await act(async () => answers.shift()!({ kind }));
      await settle();
    };
    const sent = () => putPreference.mock.calls.map(([, preference]) => preference);
    const shown = () => mounted.read().preferences.kitchen ?? "neutral";
    const toasts = () => mounted.undo.toasts.map((t) => t.request.messageKey);
    const desfazer = () => act(async () => mounted.undo.undo(mounted.undo.toasts.length - 1));
    return { tap, answer, sent, shown, toasts, desfazer };
  }

  it("draws a tap made while the write is in flight and sends it after", async () => {
    const { tap, answer, sent, shown } = await mountTaps();
    await tap("like");
    await tap("dislike");
    expect(shown()).toBe("dislike");
    expect(sent()).toEqual(["like"]);
    await answer();
    expect(sent()).toEqual(["like", "dislike"]);
  });

  it("never sends a value that a later tap replaced", async () => {
    const { tap, answer, sent, shown } = await mountTaps();
    await tap("like");
    await tap("dislike");
    await tap("neutral");
    await answer();
    await answer();
    expect(sent()).toEqual(["like", "neutral"]);
    expect(shown()).toBe("neutral");
  });

  it("shows one Toast for a run of taps, and Desfazer writes the value before the run", async () => {
    const { tap, answer, sent, shown, toasts, desfazer } = await mountTaps();
    await tap("like");
    await tap("dislike");
    await answer();
    await answer();
    expect(toasts()).toEqual(["profile.saved"]);
    await desfazer();
    await answer();
    expect(sent()).toEqual(["like", "dislike", "neutral"]);
    expect(shown()).toBe("neutral");
  });

  it("keeps the newer tap and says nothing when a replaced write fails", async () => {
    const { tap, answer, shown, toasts } = await mountTaps();
    await tap("like");
    await tap("dislike");
    await answer("error");
    expect(shown()).toBe("dislike");
    await answer();
    expect(shown()).toBe("dislike");
    expect(toasts()).toEqual(["profile.saved"]);
  });

  it.each([
    { first: "ok" as const, held: "like" },
    { first: "error" as const, held: "neutral" },
  ])("shows what the server holds when the last write fails after the first answered $first", async ({ first, held }) => {
    const { tap, answer, shown, toasts } = await mountTaps();
    await tap("like");
    await tap("dislike");
    await answer(first);
    await answer("error");
    expect(shown()).toBe(held);
    expect(toasts()).toEqual(["profile.saveFailed"]);
  });

  it("goes back to the last accepted value, not to one that was replaced before it was sent", async () => {
    const { tap, answer, shown } = await mountTaps();
    await tap("like");
    await tap("dislike");
    await tap("neutral");
    await answer();
    await answer("error");
    expect(shown()).toBe("like");
  });

  it.each([
    { undo: "ok" as const, server: "neutral" },
    { undo: "error" as const, server: "like" },
  ])("sends a tap made while Desfazer is $undo after it, and a failure then goes back to the server's value", async ({ undo, server }) => {
    const { tap, answer, sent, shown, toasts, desfazer } = await mountTaps();
    await tap("like");
    await answer();
    await desfazer();
    await tap("dislike");
    await answer(undo);
    expect(shown()).toBe("dislike");
    expect(sent()).toEqual(["like", "neutral", "dislike"]);
    await answer("error");
    expect(shown()).toBe(server);
    expect(toasts()).toEqual(["profile.saved", "profile.saveFailed"]);
  });

  it("goes back to the server's value when two taps waited behind a Desfazer that failed", async () => {
    const { tap, answer, sent, shown, desfazer } = await mountTaps();
    await tap("like");
    await answer();
    await desfazer();
    await tap("dislike");
    await tap("neutral");
    await answer("error");
    expect(sent()).toEqual(["like", "neutral", "neutral"]);
    await answer("error");
    expect(shown()).toBe("like");
  });

  it("ends on neutral after two fast taps from like", async () => {
    const { tap, answer, sent, shown } = await mountTaps();
    await tap("like");
    await answer();
    await tap("dislike");
    await tap("neutral");
    await answer();
    await answer();
    expect(sent()).toEqual(["like", "dislike", "neutral"]);
    expect(shown()).toBe("neutral");
  });

  it("Desfazer after a tap made during a saved Desfazer writes that same earlier value", async () => {
    const { tap, answer, sent, shown, desfazer } = await mountTaps();
    await tap("like");
    await answer();
    await desfazer();
    await tap("dislike");
    await answer();
    await answer();
    expect(shown()).toBe("dislike");
    await desfazer();
    await answer();
    expect(sent()).toEqual(["like", "neutral", "dislike", "neutral"]);
    expect(shown()).toBe("neutral");
  });

  it("still ignores a second change to the same day while its write is in flight", async () => {
    putBaseline.mockReset().mockImplementation(() => new Promise<WriteResult>(() => undefined));
    const { read, hook } = mount();
    await settle();
    await act(async () => hook().setBaseline("monday", 8));
    await settle();
    await act(async () => hook().setBaseline("monday", 4));
    expect(putBaseline).toHaveBeenCalledTimes(1);
    expect(read().baseline.monday).toBe(8);
  });
});
