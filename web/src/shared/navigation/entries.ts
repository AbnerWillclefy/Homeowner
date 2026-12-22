import type { NavigationType } from "react-router";

type Entry = { key: string; path: string };

/** The history entries this run of the app has been on, and which one it is on. */
export type Entries = { list: Entry[]; at: number };

/**
 * Follows one change of location: a push appends (dropping what was ahead), a replace swaps the current entry and a
 * pop moves. A pop to an entry the list does not hold (from before a reload) starts over.
 */
export function visit({ list, at }: Entries, entry: Entry, type: `${NavigationType}`): Entries {
  if (list.length === 0) return { list: [entry], at: 0 };
  if (list[at]!.key === entry.key) return { list, at };
  if (type === "PUSH") return { list: [...list.slice(0, at + 1), entry], at: at + 1 };
  if (type === "REPLACE") return { list: list.with(at, entry), at };
  const found = list.findIndex(({ key }) => key === entry.key);
  return found < 0 ? { list: [entry], at: 0 } : { list, at: found };
}

export const previousPath = ({ list, at }: Entries): string | undefined => list[at - 1]?.path;
