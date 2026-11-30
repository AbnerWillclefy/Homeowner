import { describe, expect, it } from "vitest";
import { createTranslate, type Catalogs } from "../../../shared/i18n/translate";
import { enUS } from "../../../shared/i18n/catalogs/en-US";
import { ptBR } from "../../../shared/i18n/catalogs/pt-BR";
import { intervalText } from "./intervalText";

const t = (...args: Parameters<ReturnType<typeof createTranslate>> extends [unknown, ...infer R] ? R : never) =>
  createTranslate({ "en-US": enUS, "pt-BR": ptBR } as Catalogs)("en-US", ...args);

describe("intervalText", () => {
  it("names a one-off, daily and the three named intervals", () => {
    expect([null, 1, 7, 14, 30].map((days) => intervalText(t, days))).toEqual(["One-off", "Every day", "Weekly", "Every 2 weeks", "Monthly"]);
  });

  it("counts the days of any other interval", () => {
    expect([2, 10, 31, 365].map((days) => intervalText(t, days))).toEqual(["Every 2 days", "Every 10 days", "Every 31 days", "Every 365 days"]);
  });
});
