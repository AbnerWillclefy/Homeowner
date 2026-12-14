import { describe, expect, it } from "vitest";
import type { Translate } from "../../../shared/i18n";
import { enUS } from "../../../shared/i18n/catalogs/en-US";
import { ptBR } from "../../../shared/i18n/catalogs/pt-BR";
import { createTranslate } from "../../../shared/i18n/translate";
import type { ChoreWire } from "../../chores/api/api";
import type { PlainAction, VoiceAction } from "../api/api";
import { actionLabel, actionRow, choiceAsk, pickOption, type Who } from "./label";

const translate = createTranslate({ "en-US": enUS, "pt-BR": ptBR });
const translator = (locale: "en-US" | "pt-BR"): Translate => (key, params) => translate(locale, key, params);
const en = translator("en-US");
const pt = translator("pt-BR");

const body: ChoreWire = {
  name: "Regar as plantas",
  category: "outdoor",
  demands: [],
  baseEffort: 2,
  importance: "normal",
  people: 1,
  intervalDays: 7,
  allowedWeekdays: [],
  buildsUp: false,
};
const create = (choreName: string, chore: ChoreWire = body): PlainAction => ({ kind: "create_chore", choreName, body: chore });

const people: Record<string, string> = { me: "Abner", ana: "Ana", bruno: "Bruno", carla: "Carla" };
const who = (today = "2026-11-25"): Who => ({ today, you: "me", name: (id) => people[id] ?? null });
const record = (over: Partial<Extract<VoiceAction, { kind: "record" }>> = {}): Extract<VoiceAction, { kind: "record" }> => ({
  kind: "record",
  choreId: "c1",
  choreName: "Dobrar a roupa",
  on: "2026-11-25",
  people: [["me"]],
  heldBy: [],
  alreadyRecorded: false,
  ...over,
});
const text = (a: Extract<VoiceAction, { kind: "record" }>, t = pt, locale: "pt-BR" | "en-US" = "pt-BR", w = who()) => actionRow(a, t, locale, w);

describe("actionRow", () => {
  it("names a create by its name and schedule", () => {
    expect(actionRow(create("Regar as plantas"), pt, "pt-BR", who())).toEqual({ verb: "Criar Afazer", meta: "Regar as plantas · Semanal" });
    expect(actionRow(create("Water the plants"), en, "en-US", who())).toEqual({ verb: "Create Chore", meta: "Water the plants · Weekly" });
  });

  it("adds the weekdays to a create's schedule", () => {
    const monday = create("x", { ...body, allowedWeekdays: [1] });
    expect(actionRow(monday, en, "en-US", who()).meta).toBe("x · Weekly, Only on Monday");
    expect(actionRow(monday, pt, "pt-BR", who()).meta).toBe("x · Semanal, Só em segunda-feira");
  });

  it("shows the new value of each changed field of an edit", () => {
    const edit: PlainAction = { kind: "edit_chore", choreId: "c1", choreName: "Mop", changed: ["intervalDays", "allowedWeekdays"], body };
    expect(actionRow(edit, en, "en-US", who()).meta).toBe("Mop · repeat Weekly, days any day");
    expect(actionRow(edit, pt, "pt-BR", who()).meta).toBe("Mop · repetição Semanal, dias qualquer dia");
  });

  it("words task actions from the app's own text", () => {
    expect(actionLabel({ kind: "take", taskId: "t", choreName: "Mop" }, pt, "pt-BR", who())).toBe("Pegar Mop");
    expect(actionLabel({ kind: "refuse", taskId: "t", choreName: "Mop" }, en, "en-US", who())).toBe("Refuse Mop");
  });
});

describe("a record's words", () => {
  it("is the Chore alone when it is yours and today", () => {
    expect(text(record())).toEqual({ verb: "Concluir", meta: "Dobrar a roupa" });
    expect(text(record(), en, "en-US").verb).toBe("Complete");
  });

  it.each([
    ["2026-11-24", "ontem"],
    ["2026-11-23", "anteontem"],
  ])("says the day %s as %s", (on, day) => {
    expect(text(record({ on })).meta).toBe(`Dobrar a roupa · ${day}`);
  });

  it("gives an older day as the weekday and date, from the Home's today", () => {
    expect(text(record({ on: "2026-11-20" })).meta).toBe("Dobrar a roupa · sexta-feira, 20 de novembro");
    expect(text(record({ on: "2025-11-20" }), en, "en-US").meta).toBe("Dobrar a roupa · Thursday, November 20, 2025");
  });

  it("names someone else, and everyone when there are several", () => {
    expect(text(record({ people: [["ana"]] })).meta).toBe("Dobrar a roupa · para Ana");
    expect(text(record({ people: [["ana"], ["bruno"]] })).meta).toBe("Dobrar a roupa · Ana e Bruno");
    expect(text(record({ people: [["me"], ["ana"]] })).meta).toBe("Dobrar a roupa · Abner e Ana");
  });

  it("says who held the Task", () => {
    expect(text(record({ heldBy: ["carla"] })).meta).toBe("Dobrar a roupa · estava com Carla");
    expect(text(record({ on: "2026-11-23", people: [["ana"], ["bruno"]], heldBy: ["carla"] })).meta).toBe("Dobrar a roupa · anteontem · Ana e Bruno · estava com Carla");
  });

  it("never renders an id the residents query does not know", () => {
    const meta = text(record({ people: [["stranger"]], heldBy: ["ghost"] })).meta;
    expect(meta).toBe("Dobrar a roupa");
    expect(text(record({ people: [["ana"], ["stranger"]] })).meta).not.toContain("stranger");
    expect(text(record({ people: [["ana"], ["stranger"]] })).meta).toBe("Dobrar a roupa · Ana");
  });

  it("shows no one for a person still to pick", () => {
    expect(text(record({ people: [["ana"], ["bruno", "carla"]] })).meta).toBe("Dobrar a roupa · Ana");
  });

  it("is muted as already recorded, with its day", () => {
    expect(text(record({ alreadyRecorded: true, on: "2026-11-24" })).meta).toBe("Dobrar a roupa · Já registrado ontem");
    expect(text(record({ alreadyRecorded: true })).meta).toBe("Dobrar a roupa · Já registrado hoje");
  });
});

describe("pickOption", () => {
  const accept = (openedOn?: string): PlainAction => ({ kind: "accept", taskId: "t", choreName: "Limpar o banheiro", ...(openedOn && { openedOn }) });

  it("tells two Tasks of the same Chore apart by the day each opened, with no hint", () => {
    expect(pickOption(accept("2026-11-25"), pt, "pt-BR", who())).toEqual({ name: "Limpar o banheiro · hoje", hint: null });
    expect(pickOption(accept("2026-11-23"), pt, "pt-BR", who())).toEqual({ name: "Limpar o banheiro · anteontem", hint: null });
    expect(pickOption(accept("2026-11-25"), en, "en-US", who()).name).toBe("Limpar o banheiro · today");
    expect(pickOption(accept("2026-11-23"), en, "en-US", who()).name).toBe("Limpar o banheiro · day before yesterday");
    expect(pickOption(accept("2026-11-20"), pt, "pt-BR", who()).name).toBe("Limpar o banheiro · sexta-feira, 20 de novembro");
  });

  it("is the name alone for a Task with no day, and shows no verb", () => {
    expect(pickOption(accept(), pt, "pt-BR", who())).toEqual({ name: "Limpar o banheiro", hint: null });
  });

  it("shows when a Chore was last done as the hint", () => {
    expect(pickOption(record({ lastDone: "2026-11-22" }), pt, "pt-BR", who())).toEqual({ name: "Dobrar a roupa", hint: "Última vez: há 3 dias" });
    expect(pickOption(record({ lastDone: "2026-11-24" }), pt, "pt-BR", who()).hint).toBe("Última vez: ontem");
    expect(pickOption(record({ lastDone: "2026-11-25" }), pt, "pt-BR", who()).hint).toBe("Última vez: hoje");
    expect(pickOption(record({ lastDone: "2026-11-22" }), en, "en-US", who()).hint).toBe("Last time: 3 days ago");
    expect(pickOption(record({ lastDone: "2026-11-24" }), en, "en-US", who()).hint).toBe("Last time: yesterday");
  });

  it("has no hint without a last Completion, for a record or an edit", () => {
    expect(pickOption(record(), pt, "pt-BR", who()).hint).toBeNull();
    const edit: PlainAction = { kind: "edit_chore", choreId: "c", choreName: "Mop", changed: ["name"], body };
    expect(pickOption(edit, pt, "pt-BR", who())).toEqual({ name: "Mop", hint: null });
    expect(pickOption({ ...edit, lastDone: "2026-11-22" }, pt, "pt-BR", who()).hint).toBe("Última vez: há 3 dias");
  });
});

describe("choiceAsk", () => {
  it("asks which Chore for edits too", () => {
    const edit: PlainAction = { kind: "edit_chore", choreId: "c", choreName: "Mop", changed: ["name"], body };
    expect(choiceAsk({ kind: "choice", candidates: [edit, edit] })).toBe("voice.ask.chore");
  });

  it("asks which Chore for records and which task for anything else", () => {
    expect(choiceAsk({ kind: "choice", candidates: [record(), record()] })).toBe("voice.ask.chore");
    expect(choiceAsk({ kind: "choice", candidates: [{ kind: "take", taskId: "t", choreName: "x" }] })).toBe("voice.ask.task");
  });
});
