// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { useOnline } from "./useOnline";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("follows the browser's online and offline events", () => {
  let line = true;
  Object.defineProperty(navigator, "onLine", { configurable: true, get: () => line });
  const container = document.createElement("div");
  const root = createRoot(container);
  const Probe = () => createElement("span", null, useOnline() ? "online" : "offline");
  act(() => root.render(createElement(Probe)));
  expect(container.textContent).toBe("online");
  line = false;
  act(() => void window.dispatchEvent(new Event("offline")));
  expect(container.textContent).toBe("offline");
  line = true;
  act(() => void window.dispatchEvent(new Event("online")));
  expect(container.textContent).toBe("online");
  act(() => root.unmount());
});
