import { describe, expect, it, vi } from "vitest";
import { routeWritesToNetwork, type RoutingInstallEvent } from "./routeWrites";

const install = (addRoutes?: RoutingInstallEvent["addRoutes"]) => {
  const waited: Promise<unknown>[] = [];
  const event = { addRoutes, waitUntil: (promise: Promise<unknown>) => void waited.push(promise) };
  return { event: event satisfies RoutingInstallEvent, waited };
};

describe("routeWritesToNetwork", () => {
  it("sends every POST and DELETE straight to the network, and keeps the install open until the rules are in", () => {
    const addRoutes = vi.fn(async () => {});
    const { event, waited } = install(addRoutes);
    routeWritesToNetwork(event);
    expect(addRoutes.mock.calls).toEqual([
      [
        [
          { condition: { requestMethod: "POST" }, source: "network" },
          { condition: { requestMethod: "DELETE" }, source: "network" },
        ],
      ],
    ]);
    expect(waited).toHaveLength(1);
  });

  it("does nothing on a browser with no static routing", () => {
    const { event, waited } = install();
    expect(() => routeWritesToNetwork(event)).not.toThrow();
    expect(waited).toHaveLength(0);
  });

  it("does not fail the install when the browser rejects the rules", async () => {
    const { event, waited } = install(() => Promise.reject(new TypeError("unsupported rule")));
    routeWritesToNetwork(event);
    expect(waited).toHaveLength(1);
    await expect(waited[0]).resolves.toBeUndefined();
  });
});
