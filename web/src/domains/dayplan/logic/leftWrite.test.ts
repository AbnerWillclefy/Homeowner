// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { forgetLeftWrite, hasLeftWrite, noteLeftWrite } from "./leftWrite";

afterEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("a write left behind by the page", () => {
  it("is remembered until forgotten", () => {
    expect(hasLeftWrite()).toBe(false);
    noteLeftWrite();
    expect(hasLeftWrite()).toBe(true);
    forgetLeftWrite();
    expect(hasLeftWrite()).toBe(false);
  });

  it("is stale after a minute", () => {
    vi.useFakeTimers();
    noteLeftWrite();
    vi.advanceTimersByTime(59_000);
    expect(hasLeftWrite()).toBe(true);
    vi.advanceTimersByTime(2_000);
    expect(hasLeftWrite()).toBe(false);
  });

  it("never throws where storage is blocked", () => {
    for (const method of ["getItem", "setItem", "removeItem"] as const) {
      vi.spyOn(Storage.prototype, method).mockImplementation(() => {
        throw new Error("blocked");
      });
    }
    expect(() => noteLeftWrite()).not.toThrow();
    expect(() => forgetLeftWrite()).not.toThrow();
    expect(hasLeftWrite()).toBe(false);
  });
});
