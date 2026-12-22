import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSubmitOnce } from "../../../shared/ui/useSubmitOnce";
import { browserRemindersDeps } from "../logic/browserDeps";
import { isIOS, readPlatformEnv, reminderAvailability, type ReminderAvailability } from "@homeowner/bedrock";
import type { RemindersProblem } from "../logic/problemText";
import { launchSyncGate, LAUNCH_SYNC_FALLBACK_MS, type LaunchSyncGate } from "../logic/launchSyncGate";
import { disableReminders, enableReminders, syncOnLaunch } from "../logic/reminders";

export type RemindersState =
  | { kind: "off" }
  | { kind: "working" }
  | { kind: "on"; endpoint: string; turnOffError?: string }
  | { kind: "problem"; problem: RemindersProblem };

/**
 * Only mounted while signed in (see App), so nothing here calls a protected route when signed out. The launch
 * re-subscribe waits until the first page load has settled (`markPageSettled`), or `LAUNCH_SYNC_FALLBACK_MS` if no
 * page reports it, so reminder setup never competes with the first screen. `enable` never waits.
 *
 * `blocked` is the device blocking notifications (permission `denied`), which only its settings can change. It is read
 * at mount and each time the app becomes visible again, since the Resident changes it outside the app.
 */
export function usePush() {
  const env = useMemo(readPlatformEnv, []);
  const availability: ReminderAvailability = reminderAvailability(env);
  const ios = isIOS(env);
  const [reminders, setReminders] = useState<RemindersState>({ kind: "off" });
  const [blocked, setBlocked] = useState(false);

  // A blocked device has no subscription left to show as on, and an earlier failure no longer says anything.
  const readBlocked = useCallback(() => {
    const denied = availability.kind === "available" && Notification.permission === "denied";
    setBlocked(denied);
    if (denied) setReminders({ kind: "off" });
  }, [availability.kind]);
  useEffect(() => {
    readBlocked();
    const onVisibility = () => {
      if (document.visibilityState === "visible") readBlocked();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [readBlocked]);

  const gate = useRef<LaunchSyncGate | null>(null);
  /** The first page load settled (data or failure). Only the first call matters; the gate ignores the rest. */
  const markPageSettled = useCallback(() => gate.current?.settled(), []);

  // Re-subscribe on every launch, after the first page load settles. This never prompts; failures are only logged.
  useEffect(() => {
    if (availability.kind !== "available") return;
    let cancelled = false;
    const launch = launchSyncGate(LAUNCH_SYNC_FALLBACK_MS, () => {
      syncOnLaunch(browserRemindersDeps()).then((result) => {
        if (cancelled) return;
        if (result.kind === "enabled") setReminders({ kind: "on", endpoint: result.endpoint });
        else if (result.kind !== "skipped") {
          // Launch never alerts; the original error was already logged by syncOnLaunch.
          const detail = result.kind === "browser-error" ? `${result.kind} (${result.name})` : result.kind;
          console.warn(`Could not refresh reminders on launch: ${detail}`);
        }
      });
    });
    gate.current = launch;
    return () => {
      cancelled = true;
      launch.dispose();
      gate.current = null;
    };
  }, [availability.kind]);

  // Guarded in the handler: a double tap must not ask for permission or subscribe twice.
  const { run: enable } = useSubmitOnce(async () => {
    setReminders({ kind: "working" });
    const result = await enableReminders(browserRemindersDeps());
    setReminders(
      result.kind === "enabled" ? { kind: "on", endpoint: result.endpoint } : { kind: "problem", problem: result },
    );
    // The answer to the permission question may have been "block".
    readBlocked();
  });

  const { run: disable, pending: disabling } = useSubmitOnce(async () => {
    const result = await disableReminders(browserRemindersDeps());
    setReminders((now) => {
      if (result.kind === "disabled") return { kind: "off" };
      return now.kind === "on" ? { ...now, turnOffError: result.name } : now;
    });
  });

  return { availability, ios, blocked, reminders, enable, disable, disabling, markPageSettled };
}
