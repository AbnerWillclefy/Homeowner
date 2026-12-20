// @vitest-environment jsdom
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ShellContext } from "../../../app/components/ShellContext";
import { enUS } from "../../../shared/i18n/catalogs/en-US";
import { ptBR } from "../../../shared/i18n/catalogs/pt-BR";
import { I18nContext, type I18n } from "../../../shared/i18n/context";
import type { Locale } from "../../../shared/i18n/locales";
import { createTranslate, type Catalogs } from "../../../shared/i18n/translate";
import { PageLoading } from "../../../shared/ui/PageLoading";
import { MeHeader } from "../../profile/components/MeHeader";
import type { Tier } from "../../ranks/api/api";
import { resident, residentDetail } from "../testing/fixtures";
import { ResidentHeader } from "./ResidentHeader";
import { ResidentRow } from "./ResidentRow";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const translate = createTranslate({ "en-US": enUS, "pt-BR": ptBR } as Catalogs);

let container: HTMLElement;
let root: Root;
beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function show(locale: Locale, node: ReactNode) {
  const i18n: I18n = { locale, setLocale: () => {}, t: (key, params) => translate(locale, key, params) };
  act(() => root.render(createElement(I18nContext.Provider, { value: i18n }, createElement(MemoryRouter, null, node))));
}
/** The frame: the aria-hidden ring around the avatar, which holds the emblem's polygons. */
const frame = () => container.querySelector<HTMLElement>('span[aria-hidden="true"].rounded-full.border-2');
const corners = () => frame()?.querySelector("polygon")?.getAttribute("points")?.split(" ").length;

describe("the frame on a housemate's row", () => {
  it.each([
    ["bronze", 3, "Bronze"],
    ["silver", 4, "Prata"],
    ["gold", 5, "Ouro"],
    ["platinum", 6, "Platina"],
    ["diamond", 7, "Diamante"],
  ] as [Tier, number, string][])("rings %s with %i corners and says its name beside the count, never points", (tier, n, name) => {
    show("pt-BR", createElement(ResidentRow, { resident: { ...resident("r2", "Ana"), tier }, plan: null }));
    expect(frame()!.className).toContain(`border-tier-${tier}`);
    expect(corners()).toBe(n);
    expect(container.textContent).toContain(`${name} · 0 concluída hoje`);
    expect(container.textContent).not.toMatch(/pontos|dias?\b/);
  });

  it("draws no frame and no tier for a Resident the API sent none for", () => {
    show("pt-BR", createElement(ResidentRow, { resident: resident("r2", "Ana"), plan: null }));
    expect(frame()).toBeNull();
    expect(container.textContent).toContain("0 concluída hoje");
  });
});

describe("the housemate's page", () => {
  it("frames the photo and shows the emblem and the tier's name where the Streak was", () => {
    show("pt-BR", createElement(PageLoading, { message: "x", children: createElement(ResidentHeader, { resident: { ...residentDetail("r2", "Ana"), tier: "platinum" } }) }));
    expect(frame()!.className).toContain("border-tier-platinum");
    const card = container.querySelector("section, div.flex-row, [class*=flex-row]")!;
    expect(card.textContent).toContain("Platina");
    expect(card.textContent).toContain("nível");
    expect(container.textContent).not.toMatch(/sequência/i);
  });

  it("shows only the Tasks count when there is no tier", () => {
    show("en-US", createElement(PageLoading, { message: "x", children: createElement(ResidentHeader, { resident: residentDetail("r2", "Ana") }) }));
    expect(frame()).toBeNull();
    expect(container.textContent).not.toMatch(/tier/i);
    expect(container.textContent).toContain("done in 7 days");
  });
});

describe("the frame on Me", () => {
  const shell = (tier: Tier | null) =>
    ({
      me: { state: { kind: "ready", me: { id: "u", email: "abner@exemplo.com", name: "Abner", photoUrl: null, initials: "AM", avatarTone: "kitchen" } }, refreshing: false },
      rank: { rank: tier && { points: 1, tier, nextTier: null, toNextTier: null, protectedUntil: null }, loading: false },
    }) as never;
  const mount = (tier: Tier | null) =>
    show("pt-BR", createElement(ShellContext.Provider, { value: shell(tier) }, createElement(PageLoading, { message: "x", children: createElement(MeHeader) })));

  it("rings the photo from the rank and names the tier to a screen reader", () => {
    mount("gold");
    expect(frame()!.className).toContain("border-tier-gold");
    expect(corners()).toBe(5);
    expect(container.querySelector("a")!.textContent).toContain("Nível Ouro");
  });

  it("draws the plain avatar until the rank is read", () => {
    mount(null);
    expect(frame()).toBeNull();
    expect(container.querySelector("a")!.textContent).not.toContain("Nível");
  });
});
