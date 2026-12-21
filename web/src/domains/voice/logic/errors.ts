import type { VoiceMessage } from "../hooks/useVoice";

/** What a browser speech error code means for the panel. */
export function speechError(code: string, online: boolean): VoiceMessage {
  switch (code) {
    case "service-not-allowed":
      return "device";
    case "not-allowed":
      return "permission";
    case "no-speech":
    case "aborted":
      return "nothing";
    case "network":
      // Online, it is the speech service that failed, so "no connection" would be false.
      return online ? "error" : "offline";
    default:
      // audio-capture and any code not known: ask to try again.
      return "error";
  }
}
