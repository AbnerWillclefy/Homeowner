import { describe, expect, it } from "vitest";
import { enUS } from "../../../shared/i18n/catalogs/en-US";
import { ptBR } from "../../../shared/i18n/catalogs/pt-BR";
import { createTranslate, type Catalogs } from "../../../shared/i18n/translate";
import { firstLine, weekRange } from "./weeks";

const translate = createTranslate({ "en-US": enUS, "pt-BR": ptBR } as Catalogs);
const t = (locale: "en-US" | "pt-BR") => (key: Parameters<typeof translate>[1], params?: Parameters<typeof translate>[2]) => translate(locale, key, params);

describe("weekRange", () => {
  it.each([
    ["pt-BR", "2030-11-17", "2030-11-23", "17 a 23 de nov."],
    ["pt-BR", "2030-10-28", "2030-11-03", "28 de out. a 3 de nov."],
    ["en-US", "2030-11-17", "2030-11-23", "Nov 17 to 23"],
    ["en-US", "2030-10-28", "2030-11-03", "Oct 28 to Nov 3"],
  ] as const)("writes %s %s to %s as %s", (locale, start, end, text) => {
    expect(weekRange(t(locale), locale, start, end)).toBe(text);
  });

  it("keeps the dates as written when they are not days", () => {
    expect(weekRange(t("en-US"), "en-US", "soon", "later")).toBe("soon – later");
  });
});

describe("firstLine", () => {
  it("is the text before the first line break, trimmed", () => {
    expect(firstLine("  One.\nTwo.")).toBe("One.");
    expect(firstLine("Only.")).toBe("Only.");
  });
});
