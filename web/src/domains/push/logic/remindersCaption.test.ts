import { describe, expect, it } from "vitest";
import { remindersCaption } from "./remindersCaption";

const AVAILABLE = { kind: "available" } as const;

describe("remindersCaption", () => {
  it.each([
    [AVAILABLE, "on", "7:00", { key: "me.reminders.on", params: { time: "7:00" } }],
    [AVAILABLE, "on", null, { key: "me.reminders.onNoTime" }],
    [AVAILABLE, "off", "7:00", { key: "me.reminders.off" }],
    [AVAILABLE, "working", "7:00", { key: "me.reminders.off" }],
    [AVAILABLE, "problem", null, { key: "me.reminders.off" }],
    [{ kind: "needs-install" }, "off", "7:00", { key: "me.reminders.needsInstall" }],
    // A subscription seen before the app was reopened in a tab still reads as not installed.
    [{ kind: "needs-install" }, "on", "7:00", { key: "me.reminders.needsInstall" }],
    [{ kind: "unsupported" }, "off", null, { key: "me.reminders.unsupported" }],
  ] as const)("%j with reminders %s at %s", (availability, reminders, time, expected) => {
    expect(remindersCaption(availability, { kind: reminders }, time, false)).toEqual(expected);
  });

  it.each(["off", "on", "problem"] as const)("says they are blocked when the device blocks notifications, with reminders %s", (kind) => {
    expect(remindersCaption(AVAILABLE, { kind }, "7:00", true)).toEqual({ key: "me.reminders.blocked" });
  });
});
