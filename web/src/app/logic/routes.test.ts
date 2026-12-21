import { describe, expect, it } from "vitest";
import { ONBOARDING_SCREENS } from "../../domains/onboarding/logic/screens";
import {
  authState,
  confirmNeedsEmail,
  hasTabBar,
  isHomeGated,
  isShellPath,
  isWelcomePath,
  normalizePath,
  residentIdFromPath,
  residentPath,
  safeWantedPath,
  stepFromPath,
  stepPath,
} from "./routes";

describe("stepPath and stepFromPath", () => {
  it.each(ONBOARDING_SCREENS)("round-trips %s", (step) => {
    expect(stepPath(step)).toBe(`/welcome/${step}`);
    expect(stepFromPath(stepPath(step))).toBe(step);
  });

  it.each(["install", "reminders"])("reads the old /welcome/%s address as the finish screen", (id) => {
    expect(stepFromPath(`/welcome/${id}`)).toBe("finish");
  });

  it.each(["/welcome", "/welcome/", "/welcome/nope", "/chores", "/", "/welcome/baseline/x"])(
    "gives null for %s",
    (path) => {
      expect(stepFromPath(path)).toBeNull();
    },
  );

  it("ignores a trailing slash, search and hash", () => {
    expect(stepFromPath("/welcome/baseline/?a=1#b")).toBe("baseline");
  });
});

describe("normalizePath", () => {
  it.each([
    ["/", "/"],
    ["", "/"],
    ["/chores/", "/chores"],
    ["/chores?x=1", "/chores"],
    ["/me#top", "/me"],
    ["/home/?a#b", "/home"],
  ])("%s becomes %s", (input, expected) => {
    expect(normalizePath(input)).toBe(expected);
  });
});

describe("isWelcomePath", () => {
  it("matches /welcome and below, nothing that merely starts the same", () => {
    expect(isWelcomePath("/welcome")).toBe(true);
    expect(isWelcomePath("/welcome/home")).toBe(true);
    expect(isWelcomePath("/welcomex")).toBe(false);
  });
});

describe("safeWantedPath", () => {
  it.each(["/", "/chores", "/home", "/me"])("keeps %s", (path) => {
    expect(safeWantedPath(path)).toBe(path);
  });

  it("normalises", () => {
    expect(safeWantedPath("/chores/?x=1")).toBe("/chores");
  });

  it.each([
    ["a protocol-relative URL", "//evil.test"],
    ["an absolute URL", "https://x"],
    ["a backslash trick", "/\\evil.test"],
    ["an auth path", "/signin"],
    ["the confirm path", "/confirm/"],
    ["the forgot-password path", "/forgot-password"],
    ["an onboarding path", "/welcome/home"],
    ["the welcome root", "/welcome"],
    ["a relative path", "chores"],
    ["a number", 3],
    ["undefined", undefined],
    ["null", null],
  ])("rejects %s", (_name, value) => {
    expect(safeWantedPath(value)).toBeNull();
  });
});

describe("authState", () => {
  it("forwards from to the next hop", () => {
    expect(authState({ from: "/chores" }, { email: "a@b.c" })).toEqual({ from: "/chores", email: "a@b.c" });
  });

  it("starts empty with no previous state", () => {
    expect(authState(null)).toEqual({});
    expect(authState(undefined, { email: "a@b.c" })).toEqual({ email: "a@b.c" });
  });

  it("drops an unsafe from, and does not let the patch override it", () => {
    expect(authState({ from: "//evil.test" }, { email: "a@b.c" })).toEqual({ email: "a@b.c" });
    expect(authState({ from: "/me" }, { from: "/home" } as never)).toEqual({ from: "/me" });
  });
});

describe("confirmNeedsEmail", () => {
  it("is true without an email in state", () => {
    expect(confirmNeedsEmail(null)).toBe(true);
    expect(confirmNeedsEmail({})).toBe(true);
    expect(confirmNeedsEmail({ email: "" })).toBe(true);
  });

  it("is false with an email", () => {
    expect(confirmNeedsEmail({ email: "a@b.c" })).toBe(false);
  });
});

describe("isShellPath", () => {
  it.each(["/", "/chores", "/home", "/me", "/me/", "/me?x=1"])("accepts the tab %s", (path) => {
    expect(isShellPath(path)).toBe(true);
  });

  it("accepts the edit screen under Me, with a trailing slash, search or hash", () => {
    expect(isShellPath("/me/edit")).toBe(true);
    expect(isShellPath("/me/edit/?a=1#b")).toBe(true);
  });

  it("accepts the weekly insights under Me, with a trailing slash, search or hash", () => {
    expect(isShellPath("/me/insights")).toBe(true);
    expect(isShellPath("/me/insights/?a=1#b")).toBe(true);
    expect(isShellPath("/me/insights/more")).toBe(false);
  });

  it("accepts the ranking and its nickname form, with a trailing slash, search or hash", () => {
    expect(isShellPath("/ranking")).toBe(true);
    expect(isShellPath("/ranking/?a=1#b")).toBe(true);
    expect(isShellPath("/ranking/nickname")).toBe(true);
    expect(isShellPath("/ranking/nickname/more")).toBe(false);
    expect(isShellPath("/ranking/other")).toBe(false);
  });

  it("accepts the Catalog under Chores", () => {
    expect(isShellPath("/chores/catalog")).toBe(true);
    expect(isShellPath("/chores/catalog/?a=1")).toBe(true);
  });

  it.each(["/me/other", "/me/completions", "/finances", "/finances/gastos", "/me/edit/more", "/chores/edit", "/signin", "/welcome/home", "/nope", "/mex"])("rejects %s", (path) => {
    expect(isShellPath(path)).toBe(false);
  });
});

describe("residentPath", () => {
  it("is the Resident page under the Home tab", () => {
    expect(residentPath("r-42")).toBe("/home/residents/r-42");
  });

  it("encodes an id so it can never change the path", () => {
    expect(residentPath("a/b?c")).toBe("/home/residents/a%2Fb%3Fc");
  });
});

describe("residentIdFromPath", () => {
  it("gives the id of exactly one segment under /home/residents", () => {
    expect(residentIdFromPath("/home/residents/abc")).toBe("abc");
    expect(residentIdFromPath("/home/residents/abc/?x=1#y")).toBe("abc");
  });

  it("decodes what residentPath encoded", () => {
    expect(residentIdFromPath(residentPath("a/b?c"))).toBe("a/b?c");
  });

  it.each(["/home/residents", "/home/residents/", "/home/residents/a/b", "/home", "/me/residents/a", "/home/resident/a", "/home/residents/%E0%A4%A"])(
    "gives null for %s",
    (path) => {
      expect(residentIdFromPath(path)).toBeNull();
    },
  );
});

describe("the Resident page path", () => {
  it("is a shell path, but only with exactly one id segment", () => {
    expect(isShellPath("/home/residents/abc")).toBe(true);
    expect(isShellPath("/home/residents/abc/")).toBe(true);
    expect(isShellPath("/home/residents")).toBe(false);
    expect(isShellPath("/home/residents/a/b")).toBe(false);
  });

  it("is kept as the wanted path, so a deep link survives sign-in", () => {
    expect(safeWantedPath("/home/residents/abc")).toBe("/home/residents/abc");
  });
});

describe("hasTabBar", () => {
  it.each(["/", "/chores", "/home", "/me", "/me/insights", "/home/residents/abc"])("draws the bar on %s", (path) => {
    expect(hasTabBar(path)).toBe(true);
  });

  it.each(["/me/edit", "/me/edit/", "/chores/catalog", "/chores/catalog?x=1", "/ranking", "/ranking/nickname"])("draws no bar on %s", (path) => {
    expect(hasTabBar(path)).toBe(false);
  });
});

describe("isHomeGated", () => {
  it.each(["/", "/chores", "/chores/", "/home", "/home/residents/abc"])("%s is behind the Home gate", (path) => {
    expect(isHomeGated(path)).toBe(true);
  });

  it.each(["/me", "/me/insights", "/me/edit", "/chores/catalog", "/ranking", "/home/residents"])("%s is not", (path) => {
    expect(isHomeGated(path)).toBe(false);
  });
});
