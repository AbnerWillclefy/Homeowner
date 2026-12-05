import { afterEach, describe, expect, it, vi } from "vitest";
import { browserSession, createSessionStore, type StorageLike } from "../api/client";

const KEY = "revenue.session";

function memory(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

const session = { idToken: "i", refreshToken: "r", expiresAt: 1000 };

describe("session store", () => {
  afterEach(() => localStorage.clear());

  it("keeps the browser session under the literal revenue.session key", () => {
    browserSession.save(session);
    expect(Object.keys(localStorage)).toEqual(["revenue.session"]);
  });

  it("keeps two keys on one storage apart", () => {
    const storage = memory();
    const one = createSessionStore(storage, "one");
    const two = createSessionStore(storage, "two");
    one.save(session);
    expect(two.load()).toBeNull();
    two.save(session);
    one.clear();
    expect(createSessionStore(storage, "two").load()).toEqual(session);
    expect([...storage.data.keys()]).toEqual(["two"]);
  });

  it("loads what an earlier store saved", () => {
    const storage = memory();
    createSessionStore(storage, KEY).save(session);
    expect(createSessionStore(storage, KEY).load()).toEqual(session);
  });

  it("treats a malformed value as signed out", () => {
    const storage = memory();
    storage.setItem(KEY, '{"idToken":1}');
    expect(createSessionStore(storage, KEY).load()).toBeNull();
    storage.setItem(KEY, "not json");
    expect(createSessionStore(storage, KEY).load()).toBeNull();
  });

  it("clear removes the tokens and tells subscribers", () => {
    const storage = memory();
    const store = createSessionStore(storage, KEY);
    store.save(session);
    const listener = vi.fn();
    store.subscribe(listener);
    store.clear();
    expect(storage.data.size).toBe(0);
    expect(store.load()).toBeNull();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("returns the same object until something changes", () => {
    const store = createSessionStore(memory(), KEY);
    store.save(session);
    expect(store.load()).toBe(store.load());
  });
});
