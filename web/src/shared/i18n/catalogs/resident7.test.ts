import { describe, expect, it } from "vitest";
import { createTranslate, type Catalogs } from "../translate";
import { enUS } from "./en-US";
import { ptBR } from "./pt-BR";

const t = createTranslate({ "en-US": enUS, "pt-BR": ptBR } as unknown as Catalogs);

describe("the Resident page's 7-day stat and since line", () => {
  it("says 7 days in both locales, one form for 1 and another for 5 in Portuguese", () => {
    expect(t("pt-BR", "resident.done7", { count: 1 })).toBe("concluída em 7 dias");
    expect(t("pt-BR", "resident.done7", { count: 5 })).toBe("concluídas em 7 dias");
    expect(t("en-US", "resident.done7", { count: 5 })).toBe("done in 7 days");
  });

  it("has no key for the old 30 day stat, and its empty state still names the 30 days it lists", () => {
    expect("resident.done30" in enUS).toBe(false);
    expect("resident.done30" in ptBR).toBe(false);
    expect(ptBR["resident.empty"]).toContain("30 dias");
  });

  it("names the month without a gendered noun", () => {
    expect(t("pt-BR", "resident.since", { month: "setembro" })).toBe("No lar desde setembro");
    expect(t("en-US", "resident.since", { month: "September" })).toBe("In the Home since September");
  });

  it("writes the progress with the plural of the total", () => {
    expect(t("pt-BR", "home.residents.progress", { count: 1, done: 1, total: 1 })).toBe("1 de 1 feita hoje");
    expect(t("pt-BR", "home.residents.progress", { count: 4, done: 1, total: 4 })).toBe("1 de 4 feitas hoje");
  });
});
