// @vitest-environment jsdom
// Axe in jsdom has no layout or computed colour, so `color-contrast` is off; the chip's contrast is the tokens' (bedrock/src/tokens.test.ts).
import axe from "axe-core";
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enUS } from "../../../shared/i18n/catalogs/en-US";
import { ptBR } from "../../../shared/i18n/catalogs/pt-BR";
import { I18nContext, type I18n } from "../../../shared/i18n/context";
import type { Locale } from "../../../shared/i18n/locales";
import { createTranslate, type Catalogs } from "../../../shared/i18n/translate";
import { dayPlan, task } from "../../dayplan/testing/fixtures";
import type { Rank, Tier } from "../api/api";
import { RankButton } from "./RankButton";

const today = vi.hoisted(() => ({ state: { kind: "loading" } as { kind: string; plan?: unknown } }));
vi.mock("../../dayplan/hooks/useDayPlan", () => ({ useDayPlan: () => ({ state: today.state }) }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const translate = createTranslate({ "en-US": enUS, "pt-BR": ptBR } as Catalogs);

let container: HTMLElement;
let root: Root;
beforeEach(() => {
  vi.useFakeTimers();
  today.state = { kind: "ready", plan: dayPlan({ mine: [task("a")] }) };
  // The Sheet below the tablet breakpoint is a drawer, which reads the viewport and watches its size.
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function show(locale: Locale, node: ReactNode) {
  const i18n: I18n = { locale, setLocale: () => {}, t: (key, params) => translate(locale, key, params) };
  act(() => root.render(createElement(I18nContext.Provider, { value: i18n }, node)));
}
const chip = () => container.querySelector("button")!;
const rank = (over: Partial<Rank> = {}): Rank => ({ points: 1760, tier: "gold", nextTier: "platinum", toNextTier: 1240, protectedUntil: null, seenTier: "gold", ...over });
const open = () => act(() => chip().click());
const sheet = () => document.querySelector('[role="dialog"]') as HTMLElement | null;

describe("RankButton chip", () => {
  it.each([
    ["bronze", 3, "Bronze", "Bronze"],
    ["silver", 4, "Prata", "Silver"],
    ["gold", 5, "Ouro", "Gold"],
    ["platinum", 6, "Platina", "Platinum"],
    ["diamond", 7, "Diamante", "Diamond"],
  ] as [Tier, number, string, string][])("draws %s with %i corners, named in both languages", (tier, corners, pt, en) => {
    const r = rank({ tier, nextTier: "platinum", toNextTier: 100 });
    show("pt-BR", createElement(RankButton, { rank: r, loading: false }));
    expect(chip().textContent).toContain(pt);
    expect(chip().getAttribute("aria-label")).toBe(`Nível ${pt}: faltam 100 pontos para o próximo nível`);
    expect(chip().querySelector("polygon")!.getAttribute("points")!.split(" ")).toHaveLength(corners);
    show("en-US", createElement(RankButton, { rank: r, loading: false }));
    expect(chip().getAttribute("aria-label")).toBe(`Tier ${en}: 100 points to the next tier`);
  });

  it("says the distance to the next tier, the protection date with a shield, no points, and the top tier", () => {
    const kinds: [Rank, string, string][] = [
      [rank(), "faltam 1.240", "Nível Ouro: faltam 1.240 pontos para o próximo nível"],
      [rank({ protectedUntil: "2030-11-28" }), "até 28/11", "Nível Ouro: até 28/11, protegido"],
      [rank({ points: 0, tier: "bronze", nextTier: "silver", toNextTier: 500 }), "sem pontos", "Nível Bronze: sem pontos"],
      [rank({ tier: "diamond", nextTier: null, toNextTier: null }), "nível máximo", "Nível Diamante: nível máximo"],
    ];
    for (const [r, sub, label] of kinds) {
      show("pt-BR", createElement(RankButton, { rank: r, loading: false }));
      expect(chip().textContent).toContain(sub);
      expect(chip().getAttribute("aria-label")).toBe(label);
      expect(chip().querySelector("svg.lucide-shield") !== null).toBe(r.protectedUntil !== null);
    }
  });

  it("reads the same when the points fell: the same neutral chip, no loss word", () => {
    const before = rank({ points: 1760, toNextTier: 1240 });
    const fell = rank({ points: 1480, toNextTier: 1520 });
    show("pt-BR", createElement(RankButton, { rank: before, loading: false }));
    const classBefore = chip().className;
    show("pt-BR", createElement(RankButton, { rank: fell, loading: false }));
    expect(chip().className).toBe(classBefore);
    expect(chip().textContent).toBe("Ouro faltam 1.520");
    expect(chip().textContent! + chip().getAttribute("aria-label")).not.toMatch(/perd|baix|caiu|queda/i);
    expect(chip().className).not.toMatch(/danger|warning/);
  });

  it("holds a hidden box of the chip's size while it loads, with the pill only after 300ms", () => {
    show("pt-BR", createElement(RankButton, { rank: null, loading: true }));
    const box = container.firstElementChild as HTMLElement;
    expect(box.getAttribute("aria-hidden")).toBe("true");
    expect(box.querySelector("span")).toBeNull();
    act(() => vi.advanceTimersByTime(300));
    expect(box.querySelector("span")!.className).toContain("h-10");
    expect(container.querySelector("button")).toBeNull();
  });

  it("is absent when the rank could not be read", () => {
    show("pt-BR", createElement(RankButton, { rank: null, loading: false }));
    expect(container.firstElementChild).toBeNull();
  });
});

describe("RankButton sheet", () => {
  it("opens the tier Sheet from the chip: tier, points, bar, note, the five tiers and the rules", async () => {
    show("pt-BR", createElement(RankButton, { rank: rank(), loading: false }));
    open();
    const s = sheet()!;
    expect(s.textContent).toContain("Seu nível");
    expect(s.textContent).toContain("1.760 pontos");
    expect(s.textContent).toContain("Faltam 1.240 pontos para Platina.");
    expect(s.textContent).toContain("Conclua uma tarefa hoje e o próximo nível fica mais perto.");
    const bar = s.querySelector('[role="progressbar"]')!;
    expect(bar.getAttribute("aria-valuenow")).toBe("59");
    expect(bar.getAttribute("aria-label")).toBe("Progresso até Platina");
    const ladder = s.querySelector('[aria-label="Os cinco níveis"]')!;
    expect([...ladder.children].map((li) => li.textContent)).toEqual(["Bronze", "Prata", "Ouro", "Platina", "Diamante"]);
    expect(ladder.querySelector('[aria-current="true"]')!.textContent).toBe("Ouro");
    expect(s.querySelectorAll("li").length).toBe(5 + 4);
    expect(s.textContent).toContain("Recusar uma tarefa nunca custa pontos");
    vi.useRealTimers(); // axe waits on timers
    const { violations } = await axe.run(s, { rules: { "color-contrast": { enabled: false }, region: { enabled: false } } });
    expect(violations.map((v) => v.id)).toEqual([]);
  });

  it.each([
    ["protected", rank({ protectedUntil: "2030-11-28" }), "Protegido até 28/11: seus pontos não baixam até lá.", "Faltam 1.240 pontos para Platina."],
    ["no points", rank({ points: 0, tier: "bronze", nextTier: "silver", toNextTier: 500 }), "Comece pela mais leve do plano. Sem pressa.", "Seus primeiros pontos chegam com a primeira tarefa concluída."],
  ])("says the %s state", (_name, r, note, line) => {
    show("pt-BR", createElement(RankButton, { rank: r, loading: false }));
    open();
    expect(sheet()!.textContent).toContain(note);
    expect(sheet()!.textContent).toContain(line);
  });

  const CLIMBING = "Conclua uma tarefa hoje";
  it.each([
    ["no plan yet", dayPlan({ planned: false }), rank({ points: 0, tier: "bronze", nextTier: "silver", toNextTier: 500 }), "O plano de hoje ainda não saiu. As tarefas dele somam pontos.", "Comece pela mais leve"],
    ["everything done", dayPlan({ doneToday: [{ id: "d", choreName: "d", completedAt: "2026-10-11T10:00:00Z" }] as never }), rank(), "Por hoje não há mais nada. O plano de amanhã também soma pontos.", CLIMBING],
  ])("gives no action for today with %s", (_name, plan, r, note, action) => {
    today.state = { kind: "ready", plan };
    show("pt-BR", createElement(RankButton, { rank: r, loading: false }));
    open();
    expect(sheet()!.textContent).toContain(note);
    expect(sheet()!.textContent).not.toContain(action);
  });

  it("keeps the state's note while the Day Plan has not been read", () => {
    today.state = { kind: "loading" };
    show("pt-BR", createElement(RankButton, { rank: rank(), loading: false }));
    open();
    expect(sheet()!.textContent).toContain(CLIMBING);
  });

  it("has no bar and no distance at the top tier", () => {
    show("pt-BR", createElement(RankButton, { rank: rank({ points: 9420, tier: "diamond", nextTier: null, toNextTier: null }), loading: false }));
    open();
    expect(sheet()!.querySelector('[role="progressbar"]')).toBeNull();
    expect(sheet()!.textContent).toContain("Nível máximo. Seguir o plano, no seu ritmo, mantém você aqui.");
    expect(sheet()!.textContent).toContain("9.420 pontos");
  });

  it("says no points yet at 0, and speaks of no loss", () => {
    show("en-US", createElement(RankButton, { rank: rank({ points: 0, tier: "bronze", nextTier: "silver", toNextTier: 500 }), loading: false }));
    open();
    expect(sheet()!.textContent).toContain("No points yet");
    expect(sheet()!.textContent).not.toMatch(/\blost\b|you lose/i);
  });

  it("closes with the footer button and gives the focus back to the chip", () => {
    show("pt-BR", createElement(RankButton, { rank: rank(), loading: false }));
    open();
    const close = [...sheet()!.querySelectorAll("button")].find((b) => b.textContent === "Fechar")!;
    act(() => close.click());
    act(() => vi.advanceTimersByTime(600));
    expect(sheet()).toBeNull();
    expect(document.activeElement).toBe(chip());
  });
});
