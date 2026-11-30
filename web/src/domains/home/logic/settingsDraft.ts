import type { Home, HomeSettings } from "../api/api";

/** What the form holds: all three fields, as typed. */
export type Draft = Required<HomeSettings>;

export const draftOf = ({ name, timezone, allocationTime }: Home): Draft => ({ name, timezone, allocationTime });

/** The values to send: the name trimmed, as the API stores it. */
export const settingsOfDraft = (draft: Draft): Draft => ({ ...draft, name: draft.name.trim() });

/** Whether Salvar has anything to save: any field differs from the Home (a name's edge spaces do not count). */
export function isDirty(home: Home, draft: Draft): boolean {
  const next = settingsOfDraft(draft);
  return next.name !== home.name || next.timezone !== home.timezone || next.allocationTime !== home.allocationTime;
}
