// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onlineManager, QueryClient, QueryObserver } from "@tanstack/react-query";
import { ApiFailure, type ApiFailureKind } from "./ApiFailure";
import { refetchOfflineReadsOnReconnect } from "./reconnect";

let stop: () => void;
let client: QueryClient;
beforeEach(() => {
  vi.useFakeTimers();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, networkMode: "always" } } });
  stop = refetchOfflineReadsOnReconnect(client);
});
afterEach(() => {
  onlineManager.setOnline(true);
  stop();
  vi.useRealTimers();
});

/** Subscribes an observer (or only prefetches) and waits for the first read to fail. */
async function failFirst(queryFn: () => Promise<string>, observe = true) {
  const options = { queryKey: ["x"], queryFn };
  if (!observe) {
    await client.prefetchQuery(options);
    return () => {};
  }
  const observer = new QueryObserver(client, options);
  const unsub = observer.subscribe(() => {});
  await vi.advanceTimersByTimeAsync(0);
  return () => unsub();
}

const reconnect = async () => {
  onlineManager.setOnline(false);
  onlineManager.setOnline(true);
  await vi.advanceTimersByTimeAsync(10_000);
};

describe("refetchOfflineReadsOnReconnect", () => {
  it("reads a failed offline read again until it works", async () => {
    const queryFn = vi.fn().mockRejectedValueOnce(new ApiFailure("offline")).mockRejectedValueOnce(new ApiFailure("offline")).mockResolvedValue("data");
    const unsub = await failFirst(queryFn);
    await reconnect();
    expect(client.getQueryData(["x"])).toBe("data");
    expect(queryFn).toHaveBeenCalledTimes(3);
    unsub();
  });

  it("stops after three passes", async () => {
    const queryFn = vi.fn().mockRejectedValue(new ApiFailure("offline"));
    const unsub = await failFirst(queryFn);
    await reconnect();
    expect(queryFn).toHaveBeenCalledTimes(1 + 3);
    unsub();
  });

  it.each<ApiFailureKind>(["error", "not-signed-in"])("leaves a %s failure alone", async (kind) => {
    const queryFn = vi.fn().mockRejectedValue(new ApiFailure(kind));
    const unsub = await failFirst(queryFn);
    await reconnect();
    expect(queryFn).toHaveBeenCalledTimes(1);
    unsub();
  });

  it("leaves a query with no observer alone", async () => {
    const queryFn = vi.fn().mockRejectedValue(new ApiFailure("offline"));
    await failFirst(queryFn, false);
    await reconnect();
    expect(queryFn).toHaveBeenCalledTimes(1);
  });

  it("sends nothing when the connection drops again before the first pass", async () => {
    const queryFn = vi.fn().mockRejectedValue(new ApiFailure("offline"));
    const unsub = await failFirst(queryFn);
    onlineManager.setOnline(false);
    onlineManager.setOnline(true);
    onlineManager.setOnline(false);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(queryFn).toHaveBeenCalledTimes(1);
    unsub();
  });

  it("leaves a read that is still in flight running when a pass fires", async () => {
    const queryFn = vi
      .fn<() => Promise<string>>()
      .mockResolvedValueOnce("old")
      .mockRejectedValueOnce(new ApiFailure("offline"))
      .mockImplementationOnce(() => new Promise((resolve) => setTimeout(() => resolve("data"), 1500)))
      .mockResolvedValue("again");
    const unsub = await failFirst(queryFn);
    await client.refetchQueries(); // fails offline with "old" kept: TanStack cancels a refetch only when the query has data
    onlineManager.setOnline(false);
    onlineManager.setOnline(true);
    void client.refetchQueries(); // what refetchOnReconnect sends at the `online` event
    await vi.advanceTimersByTimeAsync(10_000);
    expect(queryFn).toHaveBeenCalledTimes(3);
    expect(client.getQueryData(["x"])).toBe("data");
    unsub();
  });
});
