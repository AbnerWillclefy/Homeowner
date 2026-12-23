// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HealthResult } from "../api/healthApi";
import { I18nProvider } from "../../shared/i18n";
import { HealthBanner } from "./HealthBanner";
import { HealthProvider, useHealthStatus } from "./HealthProvider";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const getHealth = vi.hoisted(() => vi.fn<(signal?: AbortSignal) => Promise<HealthResult>>());
vi.mock("../api/healthApi", () => ({ getHealth }));

let container: HTMLElement;
let root: Root;

const banners = () => container.querySelectorAll('[role="status"]');
// The query cache tells its listeners on a timer.
const flush = () => act(() => new Promise<void>((resolve) => setTimeout(resolve)));
let client: QueryClient;
let key = 0;
const read = (queryFn: () => Promise<unknown>) =>
  act(async () => {
    await client.fetchQuery({ queryKey: ["read", ++key], queryFn, retry: false }).catch(() => {});
    await new Promise<void>((resolve) => setTimeout(resolve));
  });
const succeed = () => read(async () => 1);
/** One banner per key, to stand in for the banners of the different layouts. */
const page = (...consumers: string[]) =>
  createElement(
    I18nProvider,
    null,
    createElement(
      QueryClientProvider,
      { client },
      createElement(
        HealthProvider,
        null,
        ...consumers.map((key) => createElement("section", { key }, createElement(HealthBanner))),
      ),
    ),
  );

beforeEach(() => {
  getHealth.mockReset();
  client = new QueryClient();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("HealthProvider", () => {
  it("asks the API once, however many banners mount and unmount under it", async () => {
    getHealth.mockResolvedValue({ kind: "ok" });
    act(() => root.render(page("a", "b")));
    await flush();
    act(() => root.render(page("b")));
    act(() => root.render(page("c")));
    await flush();
    expect(getHealth).toHaveBeenCalledTimes(1);
  });

  it("shows the banner in every consumer when unreachable, and Retry re-checks and clears them all", async () => {
    getHealth.mockResolvedValueOnce({ kind: "unreachable" }).mockResolvedValueOnce({ kind: "ok" });
    act(() => root.render(page("a", "b")));
    await flush();
    expect(banners()).toHaveLength(2);
    expect(getHealth).toHaveBeenCalledTimes(1);

    act(() => container.querySelector("button")!.click());
    await flush();
    expect(getHealth).toHaveBeenCalledTimes(2);
    expect(banners()).toHaveLength(0);
  });

  it("checks again when the browser comes back online", async () => {
    getHealth.mockResolvedValueOnce({ kind: "unreachable" }).mockResolvedValueOnce({ kind: "ok" });
    act(() => root.render(page("a")));
    await flush();
    expect(banners()).toHaveLength(1);

    act(() => {
      window.dispatchEvent(new Event("online"));
    });
    await flush();
    expect(getHealth).toHaveBeenCalledTimes(2);
    expect(banners()).toHaveLength(0);
  });

  it("clears unreachable when a read succeeds, without asking /healthz again", async () => {
    getHealth.mockResolvedValue({ kind: "unreachable" });
    act(() => root.render(page("a")));
    await flush();
    expect(banners()).toHaveLength(1);

    await succeed();
    expect(banners()).toHaveLength(0);
    expect(getHealth).toHaveBeenCalledTimes(1);
  });

  it("shows no banner when a read succeeded while the check that then ends unreachable was pending", async () => {
    let answer!: (result: HealthResult) => void;
    getHealth.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    act(() => root.render(page("a")));
    await succeed();
    await act(async () => answer({ kind: "unreachable" }));
    expect(banners()).toHaveLength(0);
  });

  it.each([
    ["an optimistic write", "unreachable", () => act(async () => void client.setQueryData(["read"], 1))],
    ["a failed read", "unreachable", () => read(() => Promise.reject(new Error("down")))],
    ["a successful read while the API says it is unavailable", "unavailable", succeed],
  ] as const)("keeps the banner after %s", async (_name, kind, event) => {
    getHealth.mockResolvedValue({ kind });
    act(() => root.render(page("a")));
    await flush();
    await event();
    await flush();
    expect(banners()).toHaveLength(1);
  });

  it("does not count a read from before the check that ends unreachable", async () => {
    getHealth.mockResolvedValueOnce({ kind: "ok" }).mockResolvedValueOnce({ kind: "unreachable" });
    act(() => root.render(page("a")));
    await flush();
    await succeed();
    act(() => {
      window.dispatchEvent(new Event("online"));
    });
    await flush();
    expect(banners()).toHaveLength(1);
  });

  it("throws when useHealthStatus is used outside the provider", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const Probe = () => {
      useHealthStatus();
      return null;
    };
    expect(() => act(() => root.render(createElement(Probe)))).toThrow(/HealthProvider/);
    error.mockRestore();
  });
});
