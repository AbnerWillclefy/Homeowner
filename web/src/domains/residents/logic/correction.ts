import type { CorrectionBody } from "../api/api";

/** What a Completion says about itself that a correction can change. `completedAt` is an RFC 3339 instant. */
export interface CompletionFields {
  completedAt: string;
  residentIds: string[];
}

const sameInstant = (a: string, b: string) => new Date(a).getTime() === new Date(b).getTime();
const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((id) => b.includes(id));

/** The fields of `picked` that differ from `before` (Residents compared as a set), or null when nothing does. */
export function correctionBody(before: CompletionFields, picked: CompletionFields): CorrectionBody | null {
  const body: CorrectionBody = {};
  if (!sameInstant(before.completedAt, picked.completedAt)) body.completedAt = picked.completedAt;
  if (!sameSet(before.residentIds, picked.residentIds)) body.residentIds = picked.residentIds;
  return Object.keys(body).length === 0 ? null : body;
}

/** The old values of exactly the fields `sent` had, so Desfazer after a time-only edit never names a Resident. */
export function undoBody(before: CompletionFields, sent: CorrectionBody): CorrectionBody {
  const body: CorrectionBody = {};
  if (sent.completedAt !== undefined) body.completedAt = before.completedAt;
  if (sent.residentIds !== undefined) body.residentIds = before.residentIds;
  return body;
}

/** A Chore takes exactly `people` Residents. */
export function residentChoiceProblem(selected: number, people: number): "wrong_count" | null {
  return selected === people ? null : "wrong_count";
}
