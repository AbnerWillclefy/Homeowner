import { Sparkles, Shield, type LucideIcon } from "lucide-react";
import type { MessageKey } from "../../../shared/i18n";
import type { DayView } from "../../dayplan/logic/dayView";
import type { RankState } from "./rankState";

const NOTES = {
  climbing: { key: "rank.note.climbing", icon: Sparkles },
  protected: { key: "rank.note.protected", icon: Shield },
  start: { key: "rank.note.start", icon: Sparkles },
  max: { key: "rank.note.max", icon: Sparkles },
} as const satisfies Record<RankState, { key: MessageKey; icon: LucideIcon }>;

/**
 * The tier Sheet's one note. `climbing` and `start` tell the Resident to act today, so on a day with nothing of theirs
 * to finish they say instead that the plan is not out yet, or that tomorrow's counts. `day` is null while the Day
 * Plan is unread: Today has its own alert, so the state's note stays.
 */
export function rankNoteOf(state: RankState, day: DayView | null): { key: MessageKey; icon: LucideIcon } {
  const note = NOTES[state];
  if (state === "protected" || state === "max" || day === null || day === "tasks" || day === "rescue") return note;
  return { icon: note.icon, key: day === "before" ? "rank.note.waiting" : "rank.note.tomorrow" };
}
