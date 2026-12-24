import { describe, expect, it } from "vitest";
import {
  clearStartChoice,
  newStartChoice,
  readStartChoice,
  settleStartChoice,
  writeStartChoice,
} from "./pendingStartChoice";

const NOW = 1_000_000;
const DAY = 24 * 60 * 60 * 1000;

function memory(initial?: string) {
  const data = new Map<string, string>(initial === undefined ? [] : [["homeowner.startChoice", initial]]);
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
}

const blocked = () => {
  throw new Error("blocked");
};

describe("the stored start choice", () => {
  it("is read back for the User it was stored for, and no other", () => {
    const storage = memory();
    writeStartChoice(newStartChoice("user-1", NOW), storage);
    expect(readStartChoice("user-1", storage)).toEqual({ user: "user-1", at: NOW });
    expect(readStartChoice("user-2", storage)).toBeNull();
    expect(readStartChoice(null, storage)).toBeNull();
  });

  it.each([["nonsense"], ["null"], ['{"user":"user-1"}'], ['{"user":"user-1","at":"1"}'], ['{"user":"user-1","at":1,"home":2}']])(
    "ignores %s",
    (raw) => {
      expect(readStartChoice("user-1", memory(raw))).toBeNull();
    },
  );

  it("is removed when there is none, and when cleared", () => {
    const storage = memory();
    writeStartChoice(newStartChoice("user-1", NOW), storage);
    writeStartChoice(null, storage);
    expect(storage.data.size).toBe(0);
    writeStartChoice(newStartChoice("user-1", NOW), storage);
    clearStartChoice(storage);
    expect(storage.data.size).toBe(0);
  });

  it("never throws over blocked storage", () => {
    const storage = { getItem: blocked, setItem: blocked, removeItem: blocked };
    expect(readStartChoice("user-1", storage)).toBeNull();
    expect(() => writeStartChoice(newStartChoice("user-1", NOW), storage)).not.toThrow();
    expect(() => clearStartChoice(storage)).not.toThrow();
  });
});

describe("settleStartChoice", () => {
  const choice = { user: "user-1", at: NOW };

  it("ties the choice to the first Home it sees", () => {
    expect(settleStartChoice(choice, "h1", NOW)).toEqual({ ...choice, home: "h1" });
  });

  it("keeps the same object while nothing changes, with or without a Home read yet", () => {
    const tied = { ...choice, home: "h1" };
    expect(settleStartChoice(tied, "h1", NOW)).toBe(tied);
    expect(settleStartChoice(tied, null, NOW)).toBe(tied);
    expect(settleStartChoice(choice, null, NOW)).toBe(choice);
  });

  it("drops it in another Home", () => {
    expect(settleStartChoice({ ...choice, home: "h1" }, "h2", NOW)).toBeNull();
  });

  it("drops it a day later", () => {
    expect(settleStartChoice(choice, "h1", NOW + DAY - 1)).not.toBeNull();
    expect(settleStartChoice(choice, "h1", NOW + DAY)).toBeNull();
  });
});
