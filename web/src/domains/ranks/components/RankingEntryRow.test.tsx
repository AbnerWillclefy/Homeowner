// @vitest-environment jsdom
import { act, createElement, type ComponentProps } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ShellContext } from "../../../app/components/ShellContext";
import { ptBR } from "../../../shared/i18n/catalogs/pt-BR";
import { enUS } from "../../../shared/i18n/catalogs/en-US";
import { I18nContext, type I18n } from "../../../shared/i18n/context";
import type { Locale } from "../../../shared/i18n/locales";
import { createTranslate, type Catalogs } from "../../../shared/i18n/translate";
import { createTestQueryClient, renderWithQueryClient, type Rendered } from "../../../shared/query/testing";
import type { Me } from "../../auth/api/meApi";
import type { Rank, RankingRow } from "../api/api";
import { rankingKey } from "../api/queries";
import { RankingEntryRow } from "./RankingEntryRow";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const translate = createTranslate({ "en-US": enUS, "pt-BR": ptBR } as Catalogs);
type Shell = NonNullable<ComponentProps<typeof ShellContext.Provider>["value"]>;

const ME = { nickname: "Abner" } as Me;
const RANK: Rank = { points: 1760, tier: "gold", nextTier: "platinum", toNextTier: 1240, protectedUntil: null, seenTier: "gold" };
const OWN: RankingRow = { position: 312, nickname: "Abner", tier: "gold", points: 3120, you: true };

let rendered: Rendered | undefined;
afterEach(() => {
  rendered?.unmount();
  rendered = undefined;
  vi.unstubAllGlobals();
});

async function show({ me, rank = RANK, ranking, locale = "pt-BR" }: { me: { kind: "ready"; me: Me } | { kind: "loading" }; rank?: Rank | null; ranking?: { rows: RankingRow[]; me: RankingRow | null }; locale?: Locale }) {
  // The read is a network call the test does not answer: what the row shows without it is part of what is tested.
  vi.stubGlobal("fetch", () => new Promise(() => {}));
  const i18n: I18n = { locale, setLocale: () => {}, t: (key, params) => translate(locale, key, params) };
  const shell = { me: { state: me }, rank: { rank, loading: false } } as unknown as Shell;
  const client = createTestQueryClient();
  if (ranking) client.setQueryData(rankingKey, ranking);
  rendered?.unmount();
  rendered = renderWithQueryClient(createElement(MemoryRouter, null, createElement(I18nContext.Provider, { value: i18n }, createElement(ShellContext.Provider, { value: shell }, createElement("ul", null, createElement(RankingEntryRow))))), client);
  await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 10))));
  return rendered.container.querySelector("li")!.textContent;
}

describe("RankingEntryRow", () => {
  it("invites a Resident who has not joined to pick a nickname", async () => {
    expect(await show({ me: { kind: "ready", me: { nickname: null } as Me } })).toContain(ptBR["me.ranking.join"]);
  });

  it("shows points and place for a Resident who joined", async () => {
    expect(await show({ me: { kind: "ready", me: ME }, ranking: { rows: [], me: OWN } })).toBe("RankingOuro · 3.120 pontos · 312º lugar");
  });

  it("says the same in English", async () => {
    expect(await show({ locale: "en-US", me: { kind: "ready", me: ME }, ranking: { rows: [], me: OWN } })).toContain("3,120 points · 312th place");
  });

  it("shows the points alone until the place arrives, and nothing when not even those are known", async () => {
    expect(await show({ me: { kind: "ready", me: ME } })).toContain("1.760 pontos");
    expect(await show({ me: { kind: "ready", me: ME } })).not.toContain("lugar");
    expect(await show({ me: { kind: "ready", me: ME }, rank: null })).toBe("Ranking");
  });

  it("shows no second line while who the Resident is, is still being read", async () => {
    expect(await show({ me: { kind: "loading" } })).toBe("Ranking");
  });

  it("links to the ranking", async () => {
    await show({ me: { kind: "ready", me: ME } });
    expect(rendered!.container.querySelector("a")?.getAttribute("href")).toBe("/ranking");
  });
});
