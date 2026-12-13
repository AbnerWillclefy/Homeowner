import type { Turn, VoiceAction } from "../api/api";
import { pick, pickPerson } from "./candidates";

/** The turns since the last apply, oldest first. The last one is what is pending; nothing here is ever stored. */
export type Conversation = Turn[];

/** What the API reads as history, and so the most the app keeps. */
const MAX_TURNS = 4;

/** Applying and closing the Sheet both end the conversation. */
export const clear = (): Conversation => [];

/** The reply to what was just said replaces the pending list; the oldest turn drops past the cap. */
export const reply = (c: Conversation, transcript: string, actions: VoiceAction[]): Conversation => [...c, { transcript, actions }].slice(-MAX_TURNS);

export const pending = (c: Conversation): VoiceAction[] => c.at(-1)?.actions ?? [];

/** Changes the pending list. The turn keeps the actions as they stand, so the next request sends the Resident's edits. */
const edit = (c: Conversation, change: (actions: VoiceAction[]) => VoiceAction[]): Conversation =>
  c.length === 0 ? c : [...c.slice(0, -1), { ...c[c.length - 1]!, actions: change(c[c.length - 1]!.actions) }];

export const remove = (c: Conversation, index: number) => edit(c, (as) => as.filter((_, i) => i !== index));
export const choose = (c: Conversation, index: number, candidate: number) => edit(c, (as) => as.map((a, i) => (i === index ? pick(a, candidate) : a)));
export const choosePerson = (c: Conversation, index: number, slot: number, residentId: string) =>
  edit(c, (as) => as.map((a, i) => (i === index ? pickPerson(a, slot, residentId) : a)));
