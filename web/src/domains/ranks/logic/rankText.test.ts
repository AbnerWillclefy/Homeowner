import { describe, expect, it } from "vitest";
import { enUS } from "../../../shared/i18n/catalogs/en-US";
import { ptBR } from "../../../shared/i18n/catalogs/pt-BR";
import type { Translate } from "../../../shared/i18n/context";
import type { Locale } from "../../../shared/i18n/locales";
import { createTranslate, type Catalogs } from "../../../shared/i18n/translate";
import type { Rank } from "../api/api";
import { chipText, formatDay } from "./rankText";

const translate = createTranslate({ "en-US": enUS, "pt-BR": ptBR } as Catalogs);
const text = (locale: Locale, rank: Rank) => chipText(((key, params) => translate(locale, key, params)) as Translate, locale, rank);
const gold: Rank = { points: 1760, tier: "gold", nextTier: "platinum", toNextTier: 1240, protectedUntil: null, seenTier: "gold" };

describe("chipText", () => {
  it.each([
    ["pt-BR", gold, { name: "Ouro", sub: "faltam 1.240", label: "Nível Ouro: faltam 1.240 pontos para o próximo nível" }],
    ["pt-BR", { ...gold, protectedUntil: "2030-11-28" }, { name: "Ouro", sub: "até 28/11", label: "Nível Ouro: até 28/11, protegido" }],
    ["pt-BR", { ...gold, points: 0, tier: "bronze" }, { name: "Bronze", sub: "sem pontos", label: "Nível Bronze: sem pontos" }],
    ["pt-BR", { ...gold, points: 9420, tier: "diamond", nextTier: null, toNextTier: null }, { name: "Diamante", sub: "nível máximo", label: "Nível Diamante: nível máximo" }],
    ["pt-BR", { ...gold, toNextTier: 1 }, { name: "Ouro", sub: "faltam 1", label: "Nível Ouro: falta 1 ponto para o próximo nível" }],
    ["en-US", gold, { name: "Gold", sub: "1,240 to go", label: "Tier Gold: 1,240 points to the next tier" }],
    ["en-US", { ...gold, protectedUntil: "2030-11-28" }, { name: "Gold", sub: "until 11/28", label: "Tier Gold: until 11/28, protected" }],
  ] as const)("in %s reads the expected words", (locale, rank, expected) => {
    expect(text(locale, rank)).toMatchObject(expected);
  });

  it("reads the same kind of words when the points fell: no loss word, no change in kind", () => {
    const before = text("pt-BR", gold);
    const fell = text("pt-BR", { ...gold, points: 1480, toNextTier: 1520 });
    expect(fell.sub).toBe("faltam 1.520");
    expect(fell.state).toBe(before.state);
    for (const locale of ["pt-BR", "en-US"] as const) {
      for (const rank of [gold, { ...gold, points: 1480, toNextTier: 1520 }, { ...gold, points: 0 }, { ...gold, protectedUntil: "2030-11-28" }]) {
        const { sub, label } = text(locale, rank);
        expect(`${sub} ${label}`).not.toMatch(/perd|baix|caiu|queda|lost|lose|drop|fell|down/i);
      }
    }
  });
});

describe("formatDay", () => {
  it("reads the day, not the device's zone", () => {
    expect(formatDay("2030-11-28", "pt-BR", "short")).toBe("28/11");
    expect(formatDay("2030-01-01", "en-US", "long")).toBe("January 1");
  });
});
