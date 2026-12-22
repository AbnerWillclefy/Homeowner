import type { MessageKey } from "../../../shared/i18n";
import type { ReminderAvailability } from "@homeowner/bedrock";

type Reminders = { kind: "off" | "working" | "on" | "problem" };

/** What Me's Lembretes row says: on (with the hour the plan is made, when there is a Home), off, or why it cannot be (also `blocked`: the device blocks notifications). */
export function remindersCaption(
  availability: ReminderAvailability,
  reminders: Reminders,
  time: string | null,
  blocked: boolean,
): { key: MessageKey; params?: { time: string } } {
  if (availability.kind === "needs-install") return { key: "me.reminders.needsInstall" };
  if (availability.kind === "unsupported") return { key: "me.reminders.unsupported" };
  if (blocked) return { key: "me.reminders.blocked" };
  if (reminders.kind !== "on") return { key: "me.reminders.off" };
  return time === null ? { key: "me.reminders.onNoTime" } : { key: "me.reminders.on", params: { time } };
}
