import type { MessageKey } from "../../../shared/i18n";

export interface Wording {
  key: MessageKey;
  params?: { name: string };
}

/**
 * What the Leave Dialog says about coming back. `housemates` are the other Residents, or null while the list is not
 * known (loading, failed): then it names nobody and does not claim they are the last one. With exactly one other
 * Resident it names them; with none, nobody is left to invite them and the Home is deleted.
 */
export function leaveWording(housemates: readonly { name: string }[] | null): Wording {
  if (housemates === null) return { key: "home.leave.undone" };
  if (housemates.length === 0) return { key: "home.leave.undoneLast" };
  if (housemates.length === 1) return { key: "home.leave.undoneNamed", params: { name: housemates[0]!.name } };
  return { key: "home.leave.undone" };
}
