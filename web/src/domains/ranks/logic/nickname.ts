const NICKNAME_MIN = 3;
export const NICKNAME_MAX = 20;

export type NicknameLength = "empty" | "short" | "ok" | "long";

/** The length the API counts: code points of the trimmed text, not `.length` (an emoji is two UTF-16 units). */
export const nicknameLength = (raw: string): number => Array.from(raw.trim()).length;

/** Only to disable Save and word the count: the API's answer is the truth. Empty says nothing yet, it is not an error. */
export function checkNickname(raw: string): NicknameLength {
  const length = nicknameLength(raw);
  if (length === 0) return "empty";
  if (length < NICKNAME_MIN) return "short";
  return length > NICKNAME_MAX ? "long" : "ok";
}

/** A control character drawn as a box in the preview, so the Resident sees what the API will refuse. */
export const showControls = (raw: string): string => raw.replace(/[\u0000-\u001f\u007f]/g, "□");
