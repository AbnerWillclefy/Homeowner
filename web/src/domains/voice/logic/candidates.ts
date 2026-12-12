import type { PlainAction, VoiceAction } from "../api/api";

type RecordAction = Extract<PlainAction, { kind: "record" }>;

/** The action a pick turns a choice into: the candidate itself. Anything else, or an index out of range, is unchanged. */
export function pick(action: VoiceAction, index: number): VoiceAction {
  return action.kind === "choice" ? (action.candidates[index] ?? action) : action;
}

/** A recorded day is shown, never sent and never counted. */
export const isRecorded = (a: VoiceAction): boolean => a.kind === "record" && a.alreadyRecorded;

/** Slots whose person is not one id yet: several candidates or none. A day already recorded needs no one. */
export const openSlots = (a: RecordAction): number[] =>
  a.alreadyRecorded ? [] : a.people.flatMap((slot, i) => (slot.length === 1 ? [] : [i]));

/** The actions Confirm sends: everything not already recorded. */
export const toSend = (actions: VoiceAction[]): VoiceAction[] => actions.filter((a) => !isRecorded(a));

/** Who a slot can be: its own candidates, else every Resident not already in another slot. */
export function slotOptions(action: RecordAction, slot: number, residents: string[]): string[] {
  const taken = action.people.flatMap((s, i) => (i !== slot && s.length === 1 ? s : []));
  const own = action.people[slot] ?? [];
  return (own.length > 1 ? own : residents).filter((id) => !taken.includes(id));
}

/** Resolves one slot to the Resident picked. An id another slot already holds, or a slot out of range, leaves it unchanged. */
export function pickPerson(action: VoiceAction, slot: number, residentId: string): VoiceAction {
  if (action.kind !== "record" || !action.people[slot] || action.people.some((s, i) => i !== slot && s.length === 1 && s[0] === residentId)) return action;
  return { ...action, people: action.people.map((s, i) => (i === slot ? [residentId] : s)) };
}

/** Confirm needs something to send and nothing still waiting for a pick (Chore, Task or person); removing the action unblocks it too. */
export function canConfirm(actions: VoiceAction[]): boolean {
  const left = toSend(actions);
  return left.length > 0 && left.every((a) => a.kind !== "choice" && (a.kind !== "record" || openSlots(a).length === 0));
}
