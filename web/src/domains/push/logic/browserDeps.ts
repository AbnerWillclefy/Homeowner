import { deleteSubscription, getVapidPublicKey, saveSubscription } from "../api/api";
import type { PushRegistrationLike, RemindersDeps } from "./reminders";

/** The real browser and API behind RemindersDeps. Without push support the permission reads as denied. */
export function browserRemindersDeps(): RemindersDeps {
  return {
    getPermission: () => (typeof Notification === "undefined" ? "denied" : Notification.permission),
    requestPermission: () => Notification.requestPermission(),
    getRegistration: async () => (await navigator.serviceWorker.ready) as unknown as PushRegistrationLike,
    getVapidPublicKey,
    saveSubscription,
    deleteSubscription,
    getStorage: () => localStorage,
    userAgent: navigator.userAgent,
  };
}
