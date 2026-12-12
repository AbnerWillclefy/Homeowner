import type { VoiceAction } from "../api/api";
import { toSend } from "./candidates";
export type SendResult = { kind: "ok" } | { kind: "failed"; reason: string };

/** Sends one at a time, in order: the Day Plan locks the Home per request. A failure does not stop the rest. */
export async function applyInOrder<A>(actions: A[], send: (action: A) => Promise<SendResult>): Promise<SendResult[]> {
  const results: SendResult[] = [];
  for (const action of actions) {
    try {
      results.push(await send(action));
    } catch {
      results.push({ kind: "failed", reason: "error" });
    }
  }
  return results;
}

/**
 * What Confirm does. A held undoable write goes first (ADR 0029 keeps voice out of the hold, but the Resident may have
 * tapped Recusar just before speaking), then the actions not already recorded, in order. Already recorded ones are never sent.
 */
export async function applyPending(actions: VoiceAction[], flush: () => Promise<void> | undefined, send: (action: VoiceAction) => Promise<SendResult>): Promise<SendResult[]> {
  await flush();
  return applyInOrder(toSend(actions), send);
}
