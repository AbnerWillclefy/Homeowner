export const VOICE_CONFIRM_KEY = "homeowner.voiceConfirm";

/** The storage the setting touches, injectable so the wrappers can be tested with a fake. */
export interface ConfirmEnv {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const browserEnv = (): ConfirmEnv => localStorage;

// What the switch was last set to, so it still works for the session when storage is blocked.
let session = false;

/** Whether voice actions wait for Confirm instead of a timer. Off by default; with storage unavailable it is what was set this session. */
export function readVoiceConfirm(env: ConfirmEnv = browserEnv()): boolean {
  try {
    return env.getItem(VOICE_CONFIRM_KEY) === "on";
  } catch {
    return session;
  }
}

/** Remembers the choice on this device. Off removes the key. A failing write never breaks the UI. */
export function writeVoiceConfirm(on: boolean, env: ConfirmEnv = browserEnv()): void {
  session = on;
  try {
    if (on) env.setItem(VOICE_CONFIRM_KEY, "on");
    else env.removeItem(VOICE_CONFIRM_KEY);
  } catch {
    // Not persisted; the session value above still applies.
  }
}
