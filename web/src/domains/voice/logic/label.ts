import type { Locale, MessageKey, Translate } from "../../../shared/i18n";
import { choreWeekdays } from "../../chores/logic/facts";
import { effortName } from "../../chores/logic/effortLevels";
import { intervalText } from "../../chores/logic/intervalText";
import { categoryLabel, importanceLabel, labelText } from "../../profile/logic/labels";
import { dayHeading, dayHeadingText, daysApart } from "../../residents/logic/dayHeading";
import type { ChangedField, PlainAction, VoiceAction } from "../api/api";
import type { ChoreWire } from "../../chores/api/api";

const days = (body: ChoreWire, t: Translate, locale: Locale) => choreWeekdays(body, locale) || t("voice.days.any");
const interval = (body: ChoreWire, t: Translate) => intervalText(t, typeof body.intervalDays === "number" ? body.intervalDays : null);

/** The new value of one changed field, from the proposed Chore. */
function value(field: ChangedField, body: ChoreWire, t: Translate, locale: Locale): string {
  switch (field) {
    case "name":
      return body.name;
    case "category":
      return labelText(t, categoryLabel(body.category));
    case "baseEffort":
      return effortName(t, body.baseEffort);
    case "importance":
      return labelText(t, importanceLabel(body.importance));
    case "intervalDays":
      return interval(body, t);
    case "allowedWeekdays":
      return days(body, t, locale);
  }
}

/**
 * Who the words can name, all from the app's own residents query: a name for an id, or null for an id it does not hold.
 * The model never supplies a name, so an unknown id is left out, never guessed. `today` is the Home's date.
 */
export interface Who {
  today: string;
  you: string | null;
  name: (id: string) => string | null;
}

const VERB = {
  create_chore: "voice.verb.create",
  edit_chore: "voice.verb.edit",
  accept: "voice.verb.accept",
  take: "voice.verb.take",
  refuse: "voice.verb.refuse",
  record: "voice.verb.record",
} as const satisfies Record<Exclude<VoiceAction["kind"], "choice">, MessageKey>;

const list = (names: string[], locale: Locale) => new Intl.ListFormat(locale, { type: "conjunction" }).format(names);

/** A day as the words "hoje", "ontem", "anteontem", or the weekday and date. */
function dayWord(on: string, who: Who, t: Translate, locale: Locale): string {
  const apart = daysApart(on, who.today);
  if (apart === 0) return t("voice.day.today");
  if (apart === 1) return t("voice.day.yesterday");
  if (apart === 2) return t("voice.day.dayBefore");
  return dayHeadingText(dayHeading(on, who.today), locale, { today: "", yesterday: "" }, who.today);
}

/** A record says its day only when it is not today. */
const recordDay = (on: string, who: Who, t: Translate, locale: Locale): string[] => (daysApart(on, who.today) === 0 ? [] : [dayWord(on, who, t, locale)]);

function recordMeta(action: Extract<VoiceAction, { kind: "record" }>, who: Who, t: Translate, locale: Locale): string {
  const named = action.people.flatMap((slot) => (slot.length === 1 ? [slot[0]!] : []));
  // Alone, you are not named; with someone else (or two of you) everyone is. An id the query does not hold is never named.
  const names = named.length === 1 && named[0] === who.you ? [] : named.flatMap((id) => who.name(id) ?? []);
  const people = names.length === 0 ? [] : action.people.length === 1 ? [t("voice.for", { name: names[0]! })] : [list(names, locale)];
  const held = action.heldBy.flatMap((id) => who.name(id) ?? []);
  if (action.alreadyRecorded) return `${action.choreName} · ${t("voice.recorded", { day: recordDay(action.on, who, t, locale)[0] ?? t("voice.day.today") })}`;
  return [action.choreName, ...recordDay(action.on, who, t, locale), ...people, ...(held.length > 0 ? [t("voice.heldBy", { names: list(held, locale) })] : [])].join(" · ");
}

/**
 * The words for one action row: a verb, and what it acts on. The only text from the server that appears is a Chore's
 * name (a proposed one for a create); the model's own words never do, and Residents are named from `who`. The
 * Resident's own quoted words are shown elsewhere, and only when they are in what was said.
 */
export function actionRow(action: Exclude<VoiceAction, { kind: "choice" }>, t: Translate, locale: Locale, who: Who): { verb: string; meta: string } {
  const verb = t(VERB[action.kind]);
  switch (action.kind) {
    case "create_chore": {
      const weekdays = choreWeekdays(action.body, locale);
      const schedule = [interval(action.body, t), ...(weekdays ? [t("chores.item.weekdays", { days: weekdays })] : [])].join(", ");
      return { verb, meta: `${action.choreName} · ${schedule}` };
    }
    case "edit_chore": {
      const changes = action.changed
        .map((field) => t("voice.change", { field: t(`voice.field.${field}` satisfies MessageKey), value: value(field, action.body, t, locale) }))
        .join(", ");
      return { verb, meta: `${action.choreName} · ${changes}` };
    }
    case "record":
      return { verb, meta: recordMeta(action, who, t, locale) };
    default:
      return { verb, meta: action.choreName };
  }
}

/** One line for a row, for a screen reader and a pick: the verb then what it acts on. */
export function actionLabel(action: Exclude<VoiceAction, { kind: "choice" }>, t: Translate, locale: Locale, who: Who): string {
  const { verb, meta } = actionRow(action, t, locale, who);
  return `${verb} ${meta}`;
}

/**
 * One option of a pick, which "Qual Afazer?" or "Qual tarefa?" already frames, so it has no verb. A Task is its Chore's
 * name and the day it opened, so two of the same Chore differ; a Chore's `hint` is when it was last done, or null.
 */
export function pickOption(candidate: PlainAction, t: Translate, locale: Locale, who: Who): { name: string; hint: string | null } {
  if (candidate.kind === "record" || candidate.kind === "edit_chore") {
    const { lastDone } = candidate;
    if (lastDone === undefined) return { name: candidate.choreName, hint: null };
    const apart = daysApart(lastDone, who.today);
    const when = apart === 0 ? t("voice.day.today") : apart === 1 ? t("voice.day.yesterday") : t("voice.daysAgo", { count: apart });
    return { name: candidate.choreName, hint: t("voice.lastDone", { when }) };
  }
  if (candidate.kind === "create_chore" || candidate.openedOn === undefined) return { name: candidate.choreName, hint: null };
  return { name: `${candidate.choreName} · ${dayWord(candidate.openedOn, who, t, locale)}`, hint: null };
}

/** The question over a choice's candidates: which Chore (they are records or edits of different Chores) or which Task. */
export const choiceAsk = (action: Extract<VoiceAction, { kind: "choice" }>): MessageKey =>
  action.candidates.every((c) => c.kind === "record" || c.kind === "edit_chore") ? "voice.ask.chore" : "voice.ask.task";
