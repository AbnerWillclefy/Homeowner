import { describe, expect, it } from "vitest";
import { readVoiceConfirm, writeVoiceConfirm, type ConfirmEnv } from "./confirmSetting";

function fakeEnv(broken = false) {
  const store = new Map<string, string>();
  const fail = () => {
    throw new Error("blocked");
  };
  const env: ConfirmEnv = {
    getItem: broken ? fail : (key) => store.get(key) ?? null,
    setItem: broken ? fail : (key, value) => void store.set(key, value),
    removeItem: broken ? fail : (key) => void store.delete(key),
  };
  return { env, store };
}

describe("voice confirm setting", () => {
  it("is off by default", () => expect(readVoiceConfirm(fakeEnv().env)).toBe(false));

  it("writes on under homeowner.voiceConfirm and reads it back, and off removes the key", () => {
    const { env, store } = fakeEnv();
    writeVoiceConfirm(true, env);
    expect(store.get("homeowner.voiceConfirm")).toBe("on");
    expect(readVoiceConfirm(env)).toBe(true);
    writeVoiceConfirm(false, env);
    expect(store.has("homeowner.voiceConfirm")).toBe(false);
    expect(readVoiceConfirm(env)).toBe(false);
  });

  it("ignores an unknown stored value", () => {
    const { env, store } = fakeEnv();
    store.set("homeowner.voiceConfirm", "yes");
    expect(readVoiceConfirm(env)).toBe(false);
  });

  it("with storage throwing, never throws and holds the choice for the session", () => {
    const { env } = fakeEnv(true);
    expect(readVoiceConfirm(env)).toBe(false);
    expect(() => writeVoiceConfirm(true, env)).not.toThrow();
    expect(readVoiceConfirm(env)).toBe(true);
    writeVoiceConfirm(false, env);
    expect(readVoiceConfirm(env)).toBe(false);
  });
});
