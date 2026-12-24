import { afterEach, describe, expect, it, vi } from "vitest";
import type { SaveResult, SubscriptionJSON, VapidKeyResult } from "../api/api";
import { disableReminders, enableReminders, releaseOnSignOut, SIGN_OUT_WAIT_MS, syncOnLaunch, type PushSubscriptionLike, type RemindersDeps } from "./reminders";

// "AQID" is bytes 1,2,3 and "BAUG" is bytes 4,5,6.
const KEY = "AQID";
const OTHER_KEY = "BAUG";

function fakeSub(endpoint: string, keyBytes: number[] | null): PushSubscriptionLike & { unsubscribe: ReturnType<typeof vi.fn> } {
  const json: SubscriptionJSON = { endpoint, keys: { p256dh: "pk", auth: "au" } };
  return {
    endpoint,
    options: { applicationServerKey: keyBytes ? new Uint8Array(keyBytes).buffer : null },
    toJSON: () => json,
    unsubscribe: vi.fn(async () => true),
  };
}

interface Setup {
  permission?: NotificationPermission;
  requested?: NotificationPermission;
  existing?: PushSubscriptionLike | null;
  vapid?: VapidKeyResult;
  save?: SaveResult;
  turnedOff?: boolean;
}

function setup(o: Setup = {}) {
  const created = fakeSub("https://push.example/new", [1, 2, 3]);
  const subscribe = vi.fn(async (_opts: { userVisibleOnly: boolean; applicationServerKey: Uint8Array<ArrayBuffer> }) => created);
  const requestPermission = vi.fn(async () => o.requested ?? "granted");
  const saveSubscription = vi.fn(async (_sub: SubscriptionJSON, _ua: string) => o.save ?? { kind: "ok" as const });
  const deleteSubscription = vi.fn(async (_endpoint: string) => {});
  const data = new Map<string, string>(o.turnedOff ? [["homeowner.reminders", "off"]] : []);
  const storage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
  const deps: RemindersDeps = {
    deleteSubscription,
    getStorage: () => storage,
    getPermission: () => o.permission ?? "default",
    requestPermission,
    getRegistration: async () => ({
      pushManager: { getSubscription: async () => o.existing ?? null, subscribe },
    }),
    getVapidPublicKey: async () => o.vapid ?? { kind: "ok", key: KEY },
    saveSubscription,
    userAgent: "TestAgent/1",
  };
  return { deps, subscribe, requestPermission, saveSubscription, deleteSubscription, data, created };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("enableReminders", () => {
  it("asks permission, subscribes with the API's key and saves the subscription", async () => {
    const t = setup();
    const result = await enableReminders(t.deps);
    expect(result).toEqual({ kind: "enabled", endpoint: "https://push.example/new" });
    expect(t.requestPermission).toHaveBeenCalledOnce();
    const opts = t.subscribe.mock.calls[0]![0];
    expect(opts.userVisibleOnly).toBe(true);
    expect(Array.from(opts.applicationServerKey)).toEqual([1, 2, 3]);
    expect(t.saveSubscription).toHaveBeenCalledWith(t.created.toJSON(), "TestAgent/1");
  });

  it("reports denied without subscribing, and does not prompt again when already denied", async () => {
    const asked = setup({ requested: "denied" });
    expect(await enableReminders(asked.deps)).toEqual({ kind: "denied" });
    expect(asked.subscribe).not.toHaveBeenCalled();

    const already = setup({ permission: "denied" });
    expect(await enableReminders(already.deps)).toEqual({ kind: "denied" });
    expect(already.requestPermission).not.toHaveBeenCalled();
  });

  it("reports a dismissed prompt", async () => {
    const t = setup({ requested: "default" });
    expect(await enableReminders(t.deps)).toEqual({ kind: "dismissed" });
    expect(t.subscribe).not.toHaveBeenCalled();
  });

  it("skips the prompt when permission is already granted", async () => {
    const t = setup({ permission: "granted" });
    expect(await enableReminders(t.deps)).toMatchObject({ kind: "enabled" });
    expect(t.requestPermission).not.toHaveBeenCalled();
  });

  it("reports when push is not configured on the API", async () => {
    const t = setup({ vapid: { kind: "not-configured" } });
    expect(await enableReminders(t.deps)).toEqual({ kind: "not-configured" });
  });

  it("reports not signed in when the API turns the session down", async () => {
    const t = setup({ save: { kind: "not-signed-in" } });
    expect(await enableReminders(t.deps)).toEqual({ kind: "not-signed-in" });
  });

  it("reports an API failure when saving fails", async () => {
    const t = setup({ save: { kind: "error" } });
    expect(await enableReminders(t.deps)).toEqual({ kind: "error" });
  });

  it("keeps a failed key fetch as error, without saving", async () => {
    const t = setup({ vapid: { kind: "error" } });
    expect(await enableReminders(t.deps)).toEqual({ kind: "error" });
    expect(t.saveSubscription).not.toHaveBeenCalled();
  });

  it("names the browser error when subscribe rejects, and does not call the API", async () => {
    const t = setup();
    t.subscribe.mockRejectedValueOnce(new DOMException("Registration failed - push service error", "AbortError"));
    expect(await enableReminders(t.deps)).toEqual({ kind: "browser-error", name: "AbortError" });
    expect(t.saveSubscription).not.toHaveBeenCalled();
  });

  it("names the browser error when getSubscription rejects", async () => {
    const t = setup();
    t.deps.getRegistration = async () => ({
      pushManager: {
        getSubscription: async () => {
          throw new DOMException("bad state", "InvalidStateError");
        },
        subscribe: t.subscribe,
      },
    });
    expect(await enableReminders(t.deps)).toEqual({ kind: "browser-error", name: "InvalidStateError" });
    expect(t.saveSubscription).not.toHaveBeenCalled();
  });

  it("names the browser error when getRegistration rejects", async () => {
    const t = setup();
    t.deps.getRegistration = async () => {
      throw new DOMException("no worker", "NotAllowedError");
    };
    expect(await enableReminders(t.deps)).toEqual({ kind: "browser-error", name: "NotAllowedError" });
    expect(t.saveSubscription).not.toHaveBeenCalled();
  });

  it("names the browser error when unsubscribing a stale subscription rejects", async () => {
    const existing = fakeSub("https://push.example/old", [4, 5, 6]);
    existing.unsubscribe.mockRejectedValueOnce(new DOMException("x", "InvalidStateError"));
    const t = setup({ existing });
    expect(await enableReminders(t.deps)).toEqual({ kind: "browser-error", name: "InvalidStateError" });
  });

  it("maps a rejected non-Error value to name unknown without throwing", async () => {
    const t = setup();
    t.subscribe.mockRejectedValueOnce("boom");
    expect(await enableReminders(t.deps)).toEqual({ kind: "browser-error", name: "unknown" });
  });

  it("maps an object with a non-string name to unknown", async () => {
    const t = setup();
    t.subscribe.mockRejectedValueOnce({ name: 42 });
    expect(await enableReminders(t.deps)).toEqual({ kind: "browser-error", name: "unknown" });
  });

  it("never puts the browser's message in the result", async () => {
    const t = setup();
    t.subscribe.mockRejectedValueOnce(new DOMException("secret internal detail", "AbortError"));
    expect(JSON.stringify(await enableReminders(t.deps))).not.toContain("secret internal detail");
  });

  it("logs the original error", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const t = setup();
    const err = new DOMException("push service error", "AbortError");
    t.subscribe.mockRejectedValueOnce(err);
    await enableReminders(t.deps);
    expect(spy).toHaveBeenCalledWith(expect.any(String), err);
  });
});

describe("syncOnLaunch", () => {
  it("never prompts and does nothing unless permission is already granted", async () => {
    for (const permission of ["default", "denied"] as const) {
      const t = setup({ permission });
      expect(await syncOnLaunch(t.deps)).toEqual({ kind: "skipped" });
      expect(t.requestPermission).not.toHaveBeenCalled();
      expect(t.saveSubscription).not.toHaveBeenCalled();
    }
  });

  it("saves the existing subscription again", async () => {
    const existing = fakeSub("https://push.example/old", [1, 2, 3]);
    const t = setup({ permission: "granted", existing });
    expect(await syncOnLaunch(t.deps)).toEqual({ kind: "enabled", endpoint: "https://push.example/old" });
    expect(t.subscribe).not.toHaveBeenCalled();
    expect(t.saveSubscription).toHaveBeenCalledWith(existing.toJSON(), "TestAgent/1");
  });

  it("creates a subscription when the browser dropped it", async () => {
    const t = setup({ permission: "granted", existing: null });
    expect(await syncOnLaunch(t.deps)).toEqual({ kind: "enabled", endpoint: "https://push.example/new" });
    expect(t.saveSubscription).toHaveBeenCalledOnce();
  });

  it("replaces a subscription made with a different key", async () => {
    const existing = fakeSub("https://push.example/old", [4, 5, 6]);
    const t = setup({ permission: "granted", existing, vapid: { kind: "ok", key: KEY } });
    expect(await syncOnLaunch(t.deps)).toEqual({ kind: "enabled", endpoint: "https://push.example/new" });
    expect(existing.unsubscribe).toHaveBeenCalledOnce();
    expect(t.subscribe).toHaveBeenCalledOnce();
  });

  it("keeps a subscription whose key matches", async () => {
    const existing = fakeSub("https://push.example/old", [4, 5, 6]);
    const t = setup({ permission: "granted", existing, vapid: { kind: "ok", key: OTHER_KEY } });
    await syncOnLaunch(t.deps);
    expect(existing.unsubscribe).not.toHaveBeenCalled();
  });

  it("reports not signed in on launch without prompting or logging an error", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const t = setup({ permission: "granted", save: { kind: "not-signed-in" } });
    expect(await syncOnLaunch(t.deps)).toEqual({ kind: "not-signed-in" });
    expect(t.requestPermission).not.toHaveBeenCalled();
    expect(spy).not.toHaveBeenCalled();
  });

  it("reports an API failure as error without logging a browser error", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await syncOnLaunch(setup({ permission: "granted", vapid: { kind: "error" } }).deps)).toEqual({ kind: "error" });
    expect(await syncOnLaunch(setup({ permission: "granted", save: { kind: "error" } }).deps)).toEqual({ kind: "error" });
    expect(spy).not.toHaveBeenCalled();
  });

  it("names a browser error and logs the original instead of throwing, and never prompts", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const t = setup({ permission: "granted" });
    const err = new DOMException("no service worker", "AbortError");
    t.subscribe.mockRejectedValueOnce(err);
    expect(await syncOnLaunch(t.deps)).toEqual({ kind: "browser-error", name: "AbortError" });
    expect(spy).toHaveBeenCalledWith(expect.any(String), err);
    expect(t.requestPermission).not.toHaveBeenCalled();
    expect(t.saveSubscription).not.toHaveBeenCalled();
  });

  it("maps a thrown getRegistration to a browser error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = setup({ permission: "granted" });
    broken.deps.getRegistration = async () => {
      throw "no service worker";
    };
    expect(await syncOnLaunch(broken.deps)).toEqual({ kind: "browser-error", name: "unknown" });
  });
});

describe("turning reminders off", () => {
  it("unsubscribes, then deletes the registration, and keeps the choice on the device", async () => {
    const existing = fakeSub("https://push.example/old", [1, 2, 3]);
    const t = setup({ permission: "granted", existing });
    expect(await disableReminders(t.deps)).toEqual({ kind: "disabled" });
    expect(existing.unsubscribe).toHaveBeenCalledOnce();
    expect(t.deleteSubscription).toHaveBeenCalledWith("https://push.example/old");
    expect(existing.unsubscribe.mock.invocationCallOrder[0]).toBeLessThan(t.deleteSubscription.mock.invocationCallOrder[0]!);
    expect(t.data.get("homeowner.reminders")).toBe("off");
  });

  it("has nothing to delete when the browser already dropped the subscription", async () => {
    const t = setup({ permission: "granted", existing: null });
    expect(await disableReminders(t.deps)).toEqual({ kind: "disabled" });
    expect(t.deleteSubscription).not.toHaveBeenCalled();
    expect(t.data.get("homeowner.reminders")).toBe("off");
  });

  it("stays on when the browser cannot unsubscribe", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const existing = fakeSub("https://push.example/old", [1, 2, 3]);
    existing.unsubscribe.mockRejectedValueOnce(new DOMException("x", "InvalidStateError"));
    const t = setup({ permission: "granted", existing });
    expect(await disableReminders(t.deps)).toEqual({ kind: "browser-error", name: "InvalidStateError" });
    expect(t.deleteSubscription).not.toHaveBeenCalled();
    expect(t.data.has("homeowner.reminders")).toBe(false);
  });

  it("subscribes nothing on the next launch", async () => {
    const t = setup({ permission: "granted", existing: null, turnedOff: true });
    expect(await syncOnLaunch(t.deps)).toEqual({ kind: "skipped" });
    expect(t.subscribe).not.toHaveBeenCalled();
    expect(t.saveSubscription).not.toHaveBeenCalled();
  });

  it("is undone by turning them on again", async () => {
    const t = setup({ permission: "granted", turnedOff: true });
    expect(await enableReminders(t.deps)).toMatchObject({ kind: "enabled" });
    expect(t.data.has("homeowner.reminders")).toBe(false);
  });

  it("still turns them off and on when storage cannot be used: they come back on the next launch", async () => {
    const t = setup({ permission: "granted", existing: null });
    t.deps.getStorage = () => {
      throw new DOMException("x", "SecurityError");
    };
    expect(await disableReminders(t.deps)).toEqual({ kind: "disabled" });
    expect(await syncOnLaunch(t.deps)).toMatchObject({ kind: "enabled" });
    expect(await enableReminders(t.deps)).toMatchObject({ kind: "enabled" });
  });
});

describe("signing out", () => {
  it("cancels this device's subscription in the browser and on the server, and no other", async () => {
    const existing = fakeSub("https://push.example/old", [1, 2, 3]);
    const t = setup({ permission: "granted", existing });
    await releaseOnSignOut(t.deps);
    expect(existing.unsubscribe).toHaveBeenCalledOnce();
    expect(t.deleteSubscription.mock.calls).toEqual([["https://push.example/old"]]);
  });

  it("is not the Resident turning reminders off: the next sign-in on the device subscribes again", async () => {
    const t = setup({ permission: "granted", existing: fakeSub("https://push.example/old", [1, 2, 3]) });
    await releaseOnSignOut(t.deps);
    expect(await syncOnLaunch(t.deps)).toMatchObject({ kind: "enabled" });
  });

  it("still tells the server when the browser cannot unsubscribe", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const existing = fakeSub("https://push.example/old", [1, 2, 3]);
    existing.unsubscribe.mockRejectedValueOnce(new DOMException("x", "InvalidStateError"));
    const t = setup({ permission: "granted", existing });
    await releaseOnSignOut(t.deps);
    expect(t.deleteSubscription).toHaveBeenCalledWith("https://push.example/old");
  });

  it("does not wait for a service worker on a device without permission", async () => {
    const t = setup({ permission: "default" });
    const getRegistration = vi.spyOn(t.deps, "getRegistration");
    await releaseOnSignOut(t.deps);
    expect(getRegistration).not.toHaveBeenCalled();
  });

  it("stops waiting when the server or the service worker never answers", async () => {
    vi.useFakeTimers();
    try {
      const t = setup({ permission: "granted", existing: fakeSub("https://push.example/old", [1, 2, 3]) });
      t.deleteSubscription.mockReturnValue(new Promise(() => {}));
      const ended = vi.fn();
      void releaseOnSignOut(t.deps).then(ended);
      await vi.advanceTimersByTimeAsync(SIGN_OUT_WAIT_MS - 1);
      expect(ended).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(ended).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });
});
