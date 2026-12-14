// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useFocusFromState } from "./useFocusFromState";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Screen() {
  useFocusFromState();
  return createElement("div", null, createElement("div", { id: "wrap" }, createElement("button", { id: "inside" }, "Open")), createElement("a", { id: "link", href: "/x" }, "Link"));
}

afterEach(() => vi.useRealTimers());

function mount(focusId: string) {
  vi.useFakeTimers();
  const host = document.createElement("div");
  document.body.append(host);
  act(() => createRoot(host).render(createElement(MemoryRouter, { initialEntries: [{ pathname: "/", state: { focusId } }] }, createElement(Screen))));
  act(() => void vi.runAllTimers());
}

describe("useFocusFromState", () => {
  it("focuses the element named in the router state", () => {
    mount("link");
    expect(document.activeElement?.id).toBe("link");
  });

  it("focuses the first button inside a wrapper that has no id on the control itself", () => {
    mount("wrap");
    expect(document.activeElement?.id).toBe("inside");
  });
});
