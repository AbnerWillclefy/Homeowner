import { describe, expect, it } from "vitest";
import { enUS } from "../../../shared/i18n/catalogs/en-US";
import { ptBR } from "../../../shared/i18n/catalogs/pt-BR";
import { createTranslate, type Catalogs } from "../../../shared/i18n/translate";
import type { Locale } from "../../../shared/i18n";
import type { Baseline, Preference } from "../api/api";
import { baselineCaption, preferenceCaption } from "./captions";

const translate = createTranslate({ "en-US": enUS, "pt-BR": ptBR } as Catalogs);
const tIn = (locale: Locale) => (key: Parameters<typeof translate>[1], params?: Parameters<typeof translate>[2]) => translate(locale, key, params);

const NORMAL = 8;
const LOW = 4;
const HIGH = 14;
const week = (patch: Partial<Baseline> = {}, base: number | null = NORMAL): Baseline => ({
  sunday: base,
  monday: base,
  tuesday: base,
  wednesday: base,
  thursday: base,
  friday: base,
  saturday: base,
  ...patch,
});

describe("baselineCaption", () => {
  it.each([
    ["pt-BR", week(), "Normal todos os dias"],
    ["en-US", week(), "Normal every day"],
    ["pt-BR", week({}, LOW), "Baixa todos os dias"],
    // The artboard's case: Low on Friday and Sunday, Normal on the other five days.
    ["pt-BR", week({ friday: LOW, sunday: LOW }), "Baixa às sextas e aos domingos"],
    ["en-US", week({ friday: LOW, sunday: LOW }), "Low on Fridays and Sundays"],
    ["pt-BR", week({ saturday: HIGH }), "Alta aos sábados"],
    ["pt-BR", week({ monday: LOW, friday: HIGH }), "Varia com o dia"],
    ["en-US", week({ monday: LOW, friday: HIGH }), "Varies by day"],
    ["pt-BR", week({ monday: null }), "Falta definir 1 dia"],
    ["pt-BR", week({}, null), "Falta definir 7 dias"],
    ["en-US", week({ monday: null, tuesday: null }), "2 days to set"],
    // An unset day wins over any other pattern.
    ["pt-BR", week({ monday: null, friday: LOW }), "Falta definir 1 dia"],
  ] as const)("in %s reads %j as %s", (locale, baseline, text) => {
    expect(baselineCaption(baseline, tIn(locale), locale)).toBe(text);
  });
});

const CATEGORIES = ["kitchen", "bathroom", "bedroom", "living_room", "laundry", "floors", "trash", "outdoor", "pets", "other"];

describe("preferenceCaption", () => {
  const caption = (locale: Locale, preferences: Record<string, Preference>) => preferenceCaption(preferences, CATEGORIES, tIn(locale), locale);

  it.each([
    ["pt-BR", {}, "Nenhuma ainda"],
    ["en-US", {}, "None yet"],
    ["pt-BR", { laundry: "like" }, "Gosta de Roupas"],
    // The artboard's case, in the Categories' own order.
    ["pt-BR", { laundry: "like", kitchen: "like" }, "Gosta de Cozinha e Roupas"],
    ["en-US", { laundry: "like", kitchen: "like" }, "Likes Kitchen and Laundry"],
    ["pt-BR", { laundry: "like", kitchen: "like", trash: "like" }, "Gosta de Cozinha, Roupas e mais 1"],
    ["en-US", { laundry: "like", kitchen: "like", trash: "like", pets: "like" }, "Likes Kitchen, Laundry, and 2 more"],
    ["pt-BR", { bathroom: "dislike" }, "Não gosta de Banheiro"],
    // Liked wins when both exist.
    ["pt-BR", { bathroom: "dislike", kitchen: "like" }, "Gosta de Cozinha"],
    ["pt-BR", { other: "like" }, "Gosta de Outros"],
  ] as const)("in %s reads %j as %s", (locale, preferences, text) => {
    expect(caption(locale, preferences as Record<string, Preference>)).toBe(text);
  });
});
