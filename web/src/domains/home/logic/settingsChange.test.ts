import { describe, expect, it, vi } from "vitest";
import type { Home, HomeSettings, UpdateHomeResult } from "../api/api";
import { settingsChange } from "./settingsChange";

const previous: Home = { id: "home-1", name: "Nosso lar", timezone: "America/Sao_Paulo", allocationTime: "07:00" };
const changed: HomeSettings = { name: "Casa", timezone: "Europe/Lisbon", allocationTime: "06:45" };

function setup(result: UpdateHomeResult | ((s: HomeSettings) => UpdateHomeResult) = (s) => ({ kind: "ok", home: { id: "home-1", name: s.name ?? "", timezone: s.timezone, allocationTime: s.allocationTime } })) {
  const sent: HomeSettings[] = [];
  const shown: Home[] = [];
  const update = async (settings: HomeSettings) => {
    sent.push(settings);
    return typeof result === "function" ? result(settings) : result;
  };
  const moved = vi.fn();
  return { sent, shown, moved, deps: { update, show: (home: Home) => shown.push(home), moved } };
}

describe("settingsChange", () => {
  it("shows the new values, then sends the whole settings with them", async () => {
    const { sent, shown, deps } = setup();
    const change = settingsChange(previous, changed, deps);
    change.apply();
    await change.send();
    expect(sent).toEqual([changed]);
    expect(shown.map((h) => h.name)).toEqual(["Casa", "Casa"]);
    expect(change.outcome).toBe("ok");
  });

  it("Desfazer writes every changed field back, not only one", async () => {
    const { sent, shown, deps } = setup();
    const change = settingsChange(previous, changed, deps);
    await change.send();
    await change.sendRevert();
    expect(sent.at(-1)).toEqual({ name: "Nosso lar", timezone: "America/Sao_Paulo", allocationTime: "07:00" });
    expect(shown.at(-1)).toEqual(previous);
  });

  it("Desfazer sends the whole previous settings, not a merge into what changed meanwhile", async () => {
    const { sent, deps } = setup();
    const first = settingsChange(previous, { ...changed, name: "Casa" }, deps);
    await first.send();
    // Another save follows; the first one's undo must still carry what it captured.
    await settingsChange({ ...previous, name: "Casa" }, { name: "Casa", timezone: "Europe/Lisbon", allocationTime: "08:00" }, deps).send();
    await first.sendRevert();
    expect(sent.at(-1)).toEqual({ name: "Nosso lar", timezone: "America/Sao_Paulo", allocationTime: "07:00" });
  });

  it("keeps the name when the values leave it out", async () => {
    const { sent, deps } = setup();
    await settingsChange(previous, { timezone: "Europe/Lisbon", allocationTime: "07:00" }, deps).send();
    expect(sent[0]!.name).toBe("Nosso lar");
  });

  it("revert puts the previous Home back on screen", () => {
    const { shown, deps } = setup();
    settingsChange(previous, changed, deps).revert();
    expect(shown).toEqual([previous]);
  });

  it("a refusal with field codes is invalid: the codes are kept for the fields and no Toast is needed", async () => {
    const refused = setup({ kind: "invalid", fields: { name: "too_long", allocationTime: "not_quarter_hour" } });
    const change = settingsChange(previous, changed, refused.deps);
    await change.send();
    expect(change.outcome).toBe("invalid");
    expect(change.fields).toEqual({ name: "too_long", allocationTime: "not_quarter_hour" });
    expect(change.failedQuietly).toBe(true);
    expect(change.failedKey).toBe("home.field.name.too_long");
    expect(refused.shown).toEqual([]);
  });

  it("names the reason of a failure for the toast, which is not quiet", async () => {
    const offline = setup({ kind: "offline" });
    const again = settingsChange(previous, changed, offline.deps);
    await again.send();
    expect(again.outcome).toBe("failed");
    expect(again.failedQuietly).toBe(false);
    expect(again.failedKey).toBe("home.settings.offline");
  });

  it.each(["moved", "none"] as const)("a Home that is no longer the caller's (%s) is read again, never put back", async (kind) => {
    const { shown, moved, deps } = setup({ kind });
    const change = settingsChange(previous, changed, deps);
    change.apply();
    await change.send();
    change.revert();
    expect(change.outcome).toBe("moved");
    expect(change.failedKey).toBe("home.moved");
    expect(change.failedQuietly).toBe(false);
    expect(moved).toHaveBeenCalledOnce();
    expect(shown.map((h) => h.name)).toEqual(["Casa"]);
  });

  it("Desfazer after a move says so too, and reads the Home again", async () => {
    let gone = false;
    const { shown, moved, deps } = setup((s) => (gone ? { kind: "moved" } : { kind: "ok", home: { ...previous, ...s, name: s.name! } }));
    const change = settingsChange(previous, changed, deps);
    await change.send();
    gone = true;
    await change.sendRevert();
    expect(change.failedKey).toBe("home.moved");
    expect(change.outcome).toBe("ok");
    expect(moved).toHaveBeenCalledOnce();
    expect(shown).toHaveLength(1);
  });

  it("is pending until it is sent", () => {
    expect(settingsChange(previous, changed, setup().deps).outcome).toBe("pending");
  });
});
