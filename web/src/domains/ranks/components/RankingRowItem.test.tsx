// @vitest-environment jsdom
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SESSION_KEY } from "../../auth/logic/session";
import { enUS } from "../../../shared/i18n/catalogs/en-US";
import { ptBR } from "../../../shared/i18n/catalogs/pt-BR";
import { I18nContext, type I18n } from "../../../shared/i18n/context";
import type { Locale } from "../../../shared/i18n/locales";
import { createTranslate, type Catalogs } from "../../../shared/i18n/translate";
import { renderWithQueryClient, type Rendered } from "../../../shared/query/testing";
import { getRanking, type RankingRow } from "../api/api";
import { RankingRowItem } from "./RankingRowItem";

const translate = createTranslate({ "en-US": enUS, "pt-BR": ptBR } as Catalogs);
let rendered: Rendered | undefined;
afterEach(() => {
  rendered?.unmount();
  rendered = undefined;
  vi.unstubAllGlobals();
});

function show(row: RankingRow, locale: Locale = "pt-BR") {
  const i18n: I18n = { locale, setLocale: () => {}, t: (key, params) => translate(locale, key, params) };
  rendered = renderWithQueryClient(createElement(I18nContext.Provider, { value: i18n }, createElement("ul", null, createElement(RankingRowItem, { row }))));
  return rendered.container.querySelector("li")!;
}

const ROW: RankingRow = { position: 4, nickname: "Bia", tier: "platinum", points: 8730, you: false };

describe("RankingRowItem", () => {
  it("draws the position, nickname, tier and points, and says them in one sentence", () => {
    const li = show(ROW);
    expect(li.textContent).toBe("4BiaPlatina8.730");
    expect(li.getAttribute("aria-label")).toBe("4º, Bia, nível Platina, 8.730 pontos");
    expect(li.textContent).not.toContain(ptBR["ranking.you"]);
  });

  it("says Você on the own row, in both languages", () => {
    expect(show({ ...ROW, you: true }).textContent).toContain("Você");
    rendered?.unmount();
    const li = show({ ...ROW, position: 312, you: true }, "en-US");
    expect(li.textContent).toContain("You");
    expect(li.getAttribute("aria-label")).toBe("312th, Bia, you, tier Platinum, 8,730 points");
  });

  it("makes the first three places larger and the rest not", () => {
    expect(show({ ...ROW, position: 3 }).hasAttribute("data-top")).toBe(true);
    rendered?.unmount();
    expect(show({ ...ROW, position: 4 }).hasAttribute("data-top")).toBe(false);
  });

  it("draws a 20-character nickname and a 4-digit position whole", () => {
    const li = show({ ...ROW, position: 1204, nickname: "NomeDeVinteLetras_02" });
    expect(li.textContent).toContain("NomeDeVinteLetras_02");
    expect(li.textContent).toContain("1.204");
  });

  it("draws nothing but the five fields when the row carries more", () => {
    const row = { ...ROW, name: "Maria Souza", photoUrl: "https://cdn.test/maria.jpg", homeName: "Casa Azul", email: "maria@example.com" } as RankingRow;
    const li = show(row);
    for (const secret of ["Maria Souza", "maria.jpg", "Casa Azul", "maria@example.com"]) expect(li.outerHTML).not.toContain(secret);
    expect(li.querySelector("img")).toBeNull();
  });

  it("draws nothing but the five fields when the body carries more: parsed first, as the screen gets it", async () => {
    const data = new Map([[SESSION_KEY, JSON.stringify({ idToken: "id-1", refreshToken: "rt-1", expiresAt: Date.now() + 3600_000 })]]);
    vi.stubGlobal("localStorage", { getItem: (k: string) => data.get(k) ?? null, setItem: () => {}, removeItem: () => {} });
    vi.stubGlobal("fetch", async () => Response.json({ rows: [{ ...ROW, name: "Maria Souza", photoUrl: "https://cdn.test/maria.jpg" }], me: null }));
    const result = await getRanking();
    if (result.kind !== "ok") throw new Error("the read failed");
    const li = show(result.ranking.rows[0]!);
    expect(li.outerHTML).not.toContain("Maria Souza");
    expect(li.outerHTML).not.toContain("maria.jpg");
    expect(li.textContent).toBe("4BiaPlatina8.730");
  });
});
