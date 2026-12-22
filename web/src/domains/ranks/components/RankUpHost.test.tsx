// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enUS } from "../../../shared/i18n/catalogs/en-US";
import { ptBR } from "../../../shared/i18n/catalogs/pt-BR";
import { I18nContext, type I18n } from "../../../shared/i18n/context";
import type { Locale } from "../../../shared/i18n/locales";
import { createTranslate, type Catalogs } from "../../../shared/i18n/translate";
import { createTestQueryClient, renderWithQueryClient, type Rendered } from "../../../shared/query/testing";
import type { Rank, SeenResult, Tier } from "../api/api";

const tierCss = readFileSync("src/domains/ranks/components/tier.css", "utf8");
const postRankSeen = vi.fn<(tier: Tier) => Promise<SeenResult>>();
vi.mock("../api/api", async (importOriginal) => ({ ...(await importOriginal<object>()), postRankSeen: (tier: Tier) => postRankSeen(tier) }));

const { rankKey } = await import("../api/queries");
const { RankUpHost } = await import("./RankUpHost");

const translate = createTranslate({ "en-US": enUS, "pt-BR": ptBR } as Catalogs);
const rank = (tier: Tier, seenTier: Tier, points = 1000): Rank => ({ points, tier, nextTier: null, toNextTier: null, protectedUntil: null, seenTier });
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 5)));
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
const press = (name: string) => act(() => [...document.querySelectorAll("button")].find((b) => b.textContent === name)!.click());

let rendered: Rendered | undefined;
let client = createTestQueryClient();
function show(r: Rank | null, { locale = "pt-BR", onToday = true }: { locale?: Locale; onToday?: boolean } = {}) {
  const i18n: I18n = { locale, setLocale: () => {}, t: (key, params) => translate(locale, key, params) };
  const node = createElement(I18nContext.Provider, { value: i18n }, createElement(RankUpHost, { rank: r, onToday }));
  if (rendered) rendered.rerender(node);
  else rendered = renderWithQueryClient(node, client);
}
const setOnline = (online: boolean) => Object.defineProperty(navigator, "onLine", { value: online, configurable: true });

beforeEach(() => {
  postRankSeen.mockReset();
  postRankSeen.mockResolvedValue({ kind: "ok" });
  client = createTestQueryClient();
  setOnline(true);
});
afterEach(() => {
  rendered?.unmount();
  rendered = undefined;
});

describe("the rank-up moment", () => {
  it("plays when the tier is above the last seen one, announced, and posts the tier shown", async () => {
    show(rank("gold", "silver"));
    await settle();
    const d = dialog()!;
    expect(d.getAttribute("aria-modal")).toBe("true");
    expect(d.getAttribute("aria-labelledby")).toBeTruthy();
    expect(document.getElementById(d.getAttribute("aria-labelledby")!)!.textContent).toBe("Você chegou a Ouro");
    expect(d.textContent).toContain("De Prata para Ouro");
    expect(d.querySelector("[data-facet]")).not.toBeNull();
    expect(postRankSeen).toHaveBeenCalledExactlyOnceWith("gold");
  });

  it("is in English too", async () => {
    show(rank("gold", "silver"), { locale: "en-US" });
    await settle();
    expect(dialog()!.textContent).toContain("From Silver to Gold");
    expect(dialog()!.textContent).toContain("You reached Gold");
    expect(dialog()!.textContent).toContain("Continue");
  });

  it("starts with focus on Continuar and returns it to the opener on close", async () => {
    const opener = document.createElement("button");
    document.body.append(opener);
    opener.focus();
    show(rank("gold", "silver"));
    await settle();
    expect(document.activeElement?.textContent).toBe("Continuar");
    await press("Continuar");
    await settle();
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it("closes with the X too", async () => {
    show(rank("gold", "silver"));
    await settle();
    await press("Fechar");
    expect(dialog()).toBeNull();
  });

  it.each([
    ["the server's last seen tier equals the tier (a second device)", rank("gold", "gold")],
    ["the tier dropped", rank("silver", "gold")],
    ["a new Resident has no points", rank("bronze", "bronze", 0)],
  ])("does not play when %s", async (_name, r) => {
    show(r);
    await settle();
    expect(dialog()).toBeNull();
    expect(postRankSeen).not.toHaveBeenCalled();
  });

  it("does not play away from Today", async () => {
    show(rank("gold", "silver"), { onToday: false });
    await settle();
    expect(dialog()).toBeNull();
    expect(postRankSeen).not.toHaveBeenCalled();
  });

  it("plays a two-tier jump once, for the new tier, and not again after it closes", async () => {
    show(rank("platinum", "silver", 3000));
    await settle();
    expect(dialog()!.textContent).toContain("De Prata para Platina");
    expect(dialog()!.textContent).toContain("Você pulou um nível");
    await press("Continuar");
    show({ ...rank("platinum", "silver", 3001) });
    await settle();
    expect(dialog()).toBeNull();
    expect(postRankSeen).toHaveBeenCalledExactlyOnceWith("platinum");
  });

  it("names the tier the Resident last saw, however far the rise", async () => {
    show(rank("platinum", "bronze", 3000));
    await settle();
    expect(dialog()!.textContent).toContain("De Bronze para Platina");
  });

  it("does not play or post while offline, and plays when back online", async () => {
    setOnline(false);
    show(rank("gold", "silver"));
    await settle();
    expect(dialog()).toBeNull();
    expect(postRankSeen).not.toHaveBeenCalled();
    setOnline(true);
    await act(async () => void window.dispatchEvent(new Event("online")));
    await settle();
    expect(dialog()).not.toBeNull();
    expect(postRankSeen).toHaveBeenCalledExactlyOnceWith("gold");
  });

  it("moves the cache's seenTier once the post succeeds", async () => {
    client.setQueryData(rankKey, rank("gold", "silver"));
    show(rank("gold", "silver"));
    await settle();
    expect(client.getQueryData<Rank>(rankKey)!.seenTier).toBe("gold");
  });

  it.each([["error"], ["offline"]] as const)("leaves the cache's seenTier as it was after a post that ends %s", async (kind) => {
    postRankSeen.mockResolvedValue({ kind });
    client.setQueryData(rankKey, rank("gold", "silver"));
    show(rank("gold", "silver"));
    await settle();
    expect(dialog()).not.toBeNull();
    expect(client.getQueryData<Rank>(rankKey)!.seenTier).toBe("silver");
  });
});

describe("the moment's motion", () => {
  it("keeps every animation under prefers-reduced-motion: no-preference, so reduced motion shows the final image", () => {
    const outside = tierCss.replace(/@media \(prefers-reduced-motion: no-preference\) \{[\s\S]*?\n\}/, "");
    expect(tierCss).toContain("animation:");
    expect(outside).not.toMatch(/animation\s*:/);
    expect(outside).toContain("@keyframes ru-draw");
  });
});
