import type { SaveResult, SubscriptionJSON, VapidKeyResult } from "../api/api";
import { base64UrlToBytes, bytesEqual } from "@homeowner/bedrock";

/** @internal used only by tests or e2e/ */
export interface PushSubscriptionLike {
  endpoint: string;
  options: { applicationServerKey: ArrayBuffer | null };
  toJSON(): SubscriptionJSON;
  unsubscribe(): Promise<boolean>;
}

export interface PushRegistrationLike {
  pushManager: {
    getSubscription(): Promise<PushSubscriptionLike | null>;
    subscribe(options: {
      userVisibleOnly: boolean;
      applicationServerKey: Uint8Array<ArrayBuffer>;
    }): Promise<PushSubscriptionLike>;
  };
}

/** Everything the reminders flow touches in the browser and the API, so it can be tested without either. */
export interface RemindersDeps {
  getPermission(): NotificationPermission;
  requestPermission(): Promise<NotificationPermission>;
  getRegistration(): Promise<PushRegistrationLike>;
  getVapidPublicKey(): Promise<VapidKeyResult>;
  saveSubscription(sub: SubscriptionJSON, userAgent: string): Promise<SaveResult>;
  deleteSubscription(endpoint: string): Promise<void>;
  /** Where this device keeps the Resident's choice to turn reminders off. Reaching it may throw. */
  getStorage(): Pick<Storage, "getItem" | "setItem" | "removeItem">;
  userAgent: string;
}

export type RemindersResult =
  | { kind: "enabled"; endpoint: string }
  /** The user (or iOS/Android settings) blocks notifications; the app cannot ask again. */
  | { kind: "denied" }
  /** The permission prompt was closed without an answer. */
  | { kind: "dismissed" }
  | { kind: "not-configured" }
  /** The session ended or the API turned it down. The browser part worked; sign in and try again. */
  | { kind: "not-signed-in" }
  /** The API did not answer, or rejected the request. The browser part worked. */
  | { kind: "error" }
  /** A browser call threw. `name` is the error's name (for example AbortError), never its message. */
  | { kind: "browser-error"; name: string };

export type SyncResult = RemindersResult | { kind: "skipped" };
export type DisableResult = { kind: "disabled" } | { kind: "browser-error"; name: string };

const CHOICE_KEY = "homeowner.reminders";

/** Storage that cannot be read or written is silent: reminders then come back on the next launch. */
function withStorage<T>(deps: RemindersDeps, run: (storage: ReturnType<RemindersDeps["getStorage"]>) => T): T | undefined {
  try {
    return run(deps.getStorage());
  } catch {
    return undefined;
  }
}

/** The name of a thrown value, read defensively: a DOMException is not an Error in every environment. */
function errorName(err: unknown): string {
  if (typeof err === "object" && err !== null && "name" in err) {
    const name = (err as { name: unknown }).name;
    if (typeof name === "string" && name !== "") return name;
  }
  return "unknown";
}

type BrowserOutcome<T> = { ok: true; value: T } | { ok: false; result: { kind: "browser-error"; name: string } };

/** Wraps browser calls only. Keeps the full error in the console and carries just its name. */
async function inBrowser<T>(run: () => Promise<T>): Promise<BrowserOutcome<T>> {
  try {
    return { ok: true, value: await run() };
  } catch (err) {
    console.error("Reminders: a browser call failed", err);
    return { ok: false, result: { kind: "browser-error", name: errorName(err) } };
  }
}

async function ensureSubscribed(deps: RemindersDeps): Promise<RemindersResult> {
  const vapid = await deps.getVapidPublicKey();
  if (vapid.kind === "not-configured") return { kind: "not-configured" };
  if (vapid.kind === "error") return { kind: "error" };

  const subscribed = await inBrowser(async () => {
    const serverKey = base64UrlToBytes(vapid.key);
    const { pushManager } = await deps.getRegistration();

    let sub = await pushManager.getSubscription();
    // A subscription made with another key cannot receive our pushes; start over.
    if (sub?.options.applicationServerKey) {
      if (!bytesEqual(new Uint8Array(sub.options.applicationServerKey), serverKey)) {
        await sub.unsubscribe();
        sub = null;
      }
    }
    return sub ?? (await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: serverKey }));
  });
  if (!subscribed.ok) return subscribed.result;

  const sub = subscribed.value;
  const saved = await deps.saveSubscription(sub.toJSON(), deps.userAgent);
  if (saved.kind === "not-signed-in") return { kind: "not-signed-in" };
  return saved.kind === "ok" ? { kind: "enabled", endpoint: sub.endpoint } : { kind: "error" };
}

/** Call only from a button tap: it is the one place that asks for notification permission. */
export async function enableReminders(deps: RemindersDeps): Promise<RemindersResult> {
  let permission = deps.getPermission();
  if (permission === "default") {
    const asked = await inBrowser(() => deps.requestPermission());
    if (!asked.ok) return asked.result;
    permission = asked.value;
  }
  if (permission === "denied") return { kind: "denied" };
  if (permission !== "granted") return { kind: "dismissed" };
  withStorage(deps, (storage) => storage.removeItem(CHOICE_KEY));
  return ensureSubscribed(deps);
}

/**
 * Runs on every launch. Subscribes any device with permission, also one whose subscription the browser dropped
 * (ADR 0005), except one whose Resident turned reminders off. Never prompts; push is best-effort, so it never throws.
 */
export async function syncOnLaunch(deps: RemindersDeps): Promise<SyncResult> {
  if (deps.getPermission() !== "granted") return { kind: "skipped" };
  if (withStorage(deps, (storage) => storage.getItem(CHOICE_KEY)) === "off") return { kind: "skipped" };
  return ensureSubscribed(deps);
}

/**
 * Turning off: unsubscribe in the browser, keep the choice on the device, then delete the registration. Permission
 * stays granted, so without the stored choice the next launch would subscribe again.
 */
export async function disableReminders(deps: RemindersDeps): Promise<DisableResult> {
  const removed = await inBrowser(async () => {
    const sub = await (await deps.getRegistration()).pushManager.getSubscription();
    await sub?.unsubscribe();
    return sub?.endpoint;
  });
  if (!removed.ok) return removed.result;
  withStorage(deps, (storage) => storage.setItem(CHOICE_KEY, "off"));
  if (removed.value !== undefined) await deps.deleteSubscription(removed.value);
  return { kind: "disabled" };
}

/** The longest a sign-out waits for the device's subscription to go. */
/** @internal used only by tests or e2e/ */
export const SIGN_OUT_WAIT_MS = 2000;

/**
 * Signing out: this device stops getting the User's reminders. It runs while the session still exists, never fails and
 * never waits longer than `SIGN_OUT_WAIT_MS`. It does not store the "off" choice: the next sign-in subscribes again.
 */
export async function releaseOnSignOut(deps: RemindersDeps): Promise<void> {
  if (deps.getPermission() !== "granted") return;
  const release = async () => {
    const found = await inBrowser(async () => (await deps.getRegistration()).pushManager.getSubscription());
    if (!found.ok || found.value === null) return;
    const sub = found.value;
    // Either one alone already stops the reminders, so neither waits for the other.
    await Promise.all([inBrowser(() => sub.unsubscribe()), deps.deleteSubscription(sub.endpoint)]);
  };
  await Promise.race([release(), new Promise<void>((done) => setTimeout(done, SIGN_OUT_WAIT_MS))]);
}
