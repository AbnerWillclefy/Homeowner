// @vitest-environment jsdom
// Axe in jsdom has no layout or computed colour, so `color-contrast` is off, as in Bedrock's showcase test; the
// contrast of the hero is checked by hand in DevTools (see the pull request's checklist).
import axe from "axe-core";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enUS } from "../../../shared/i18n/catalogs/en-US";
import { ptBR } from "../../../shared/i18n/catalogs/pt-BR";
import { I18nContext, type I18n } from "../../../shared/i18n/context";
import type { Locale } from "../../../shared/i18n/locales";
import { createTranslate, type Catalogs } from "../../../shared/i18n/translate";
import type { DayPlan } from "../api/api";
import { dayPlan, task } from "../testing/fixtures";
import { TodayHero } from "./TodayHero";

vi.mock("../../../app/components/ShellContext", () => ({
  useShell: () => ({ home: { state: { kind: "ready", home: { timezone: "America/Fortaleza" } } } }),
}));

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
  vi.useRealTimers();
});

const done = (id: string) => ({ id, choreName: id, completedAt: "2026-10-11T10:00:00Z" }) as never;
const rescue = { ...task("r"), reason: "rescue_day" };

function show(locale: Locale, plan: DayPlan | null = dayPlan()) {
  const i18n: I18n = { locale, setLocale: () => {}, t: (key, params) => translate(locale, key, params) };
  act(() =>
    root.render(
      createElement(I18nContext.Provider, { value: i18n }, createElement(TodayHero, { plan })),
    ),
  );
}

async function noViolations() {
  const { violations } = await axe.run(container, { rules: { "color-contrast": { enabled: false }, region: { enabled: false } } });
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
}

describe.each(["pt-BR", "en-US"] as const)("TodayHero in %s", (locale) => {
  const pt = locale === "pt-BR";

  it("shows no card for a plan the checker refused with no Tasks", () => {
    show(locale, dayPlan({ planned: false, rejected: true, energy: 3, mine: [] }));
    expect(container.querySelector("section")).toBeNull();
  });

  it("shows the count, the bar and the plan line, and no Energy chip and no button", async () => {
    show(locale, { ...dayPlan({ mine: [task("a"), task("b")] }), doneToday: [done("d")] });
    const bar = container.querySelector('[role="progressbar"]')!;
    expect(bar.getAttribute("aria-valuenow")).toBe("1");
    expect(bar.getAttribute("aria-valuemax")).toBe("3");
    expect(bar.getAttribute("aria-valuetext")).toBe(pt ? "1 de 3 feitas" : "1 of 3 done");
    expect(container.textContent).toContain(pt ? "1 de 3 feitas" : "1 of 3 done");
    expect(container.textContent).toContain(pt ? "Plano das 7:00, até o limite da sua energia." : "The 7:00 AM plan, up to the limit of your Energy.");
    expect(container.querySelector("button")).toBeNull();
    expect(container.textContent).not.toMatch(/Baixa|Normal|Energizad|Esgotad|Low|Energized|Drained/);
    await noViolations();
  });

  it("agrees the count with the total: one Task reads \"feita\" in pt-BR", () => {
    show(locale, { ...dayPlan({ mine: [] }), doneToday: [done("d")] });
    expect(container.textContent).toContain(pt ? "1 de 1 feita" : "1 of 1 done");
    expect(container.textContent).not.toContain("1 de 1 feitas");
  });

  it("says the points already count once everything of yours is done", () => {
    show(locale, { ...dayPlan({ mine: [] }), doneToday: [done("d")] });
    expect(container.textContent).toContain(pt ? "Você fechou o plano de hoje. Seus pontos já contam." : "You finished today's plan. Your points already count.");
    expect(container.textContent).not.toContain(pt ? "até o limite" : "up to the limit");
  });

  it("keeps the plan line while Tasks remain", () => {
    show(locale, { ...dayPlan({ mine: [task("a")] }), doneToday: [done("d")] });
    expect(container.textContent).toContain(pt ? "até o limite da sua energia" : "up to the limit of your Energy");
    expect(container.textContent).not.toMatch(/pontos já contam|points already count/);
  });

  it("says a rescue day is one Task only, with the count and the bar", () => {
    show(locale, dayPlan({ mine: [rescue], energy: 1 }));
    expect(container.textContent).toContain(pt ? "0 de 1 feita" : "0 of 1 done");
    expect(container.textContent).toContain(pt ? "Hoje é dia de resgate: uma tarefa só." : "Today is a rescue day: one Task only.");
    expect(container.querySelector('[role="progressbar"]')).not.toBeNull();
  });

  it("says a rest day is a rest day, with no figure and no bar", async () => {
    show(locale, dayPlan({ mine: [], energy: 0 }));
    expect(container.textContent).toContain(pt ? "Dia de descanso" : "Rest day");
    expect(container.textContent).toContain(pt ? "Nenhuma tarefa para você hoje." : "No Tasks for you today.");
    expect(container.querySelector('[role="progressbar"]')).toBeNull();
    expect(container.textContent).not.toMatch(/0 (de|of) 0/);
    await noViolations();
  });

  it("says nothing was proposed on a day with Energy", () => {
    show(locale, dayPlan({ mine: [], energy: 3 }));
    expect(container.textContent).toContain(pt ? "Nada proposto" : "Nothing proposed");
    expect(container.textContent).toContain(pt ? "O plano das 7:00 não propôs nada." : "The 7:00 AM plan proposed nothing.");
    expect(container.querySelector('[role="progressbar"]')).toBeNull();
  });

  it.each([
    ["task", "Você recusou as tarefas de hoje.", "You refused today's Tasks."],
    ["rescue", "Você recusou o resgate. Nada mais hoje.", "You refused the rescue Task. Nothing else today."],
  ] as const)("says a day is free after a refused %s, never that nothing was proposed", async (refused, ptLine, enLine) => {
    show(locale, dayPlan({ mine: [], energy: 3, refused }));
    expect(container.textContent).toContain(pt ? "Dia livre" : "Free day");
    expect(container.textContent).toContain(pt ? ptLine : enLine);
    expect(container.textContent).not.toMatch(pt ? /propôs|Nada proposto/ : /[Pp]roposed/);
    expect(container.querySelector('[role="progressbar"]')).toBeNull();
    await noViolations();
  });

  it("says the next plan includes a Resident the run did not plan, never a rest day", async () => {
    show(locale, dayPlan({ mine: [], energy: null }));
    expect(container.textContent).toContain(pt ? "Nada proposto" : "Nothing proposed");
    expect(container.textContent).toContain(pt ? "O próximo plano já conta com você." : "The next plan includes you.");
    expect(container.textContent).not.toMatch(pt ? /descanso|não propôs/ : /[Rr]est day|proposed nothing/);
    expect(container.querySelector('[role="progressbar"]')).toBeNull();
    await noViolations();
  });

  it("says the plan is not made yet, and when it comes", () => {
    vi.setSystemTime("2030-01-15T09:59:00Z"); // 06:59 in the Home
    show(locale, dayPlan({ planned: false, mine: [], energy: null }));
    expect(container.textContent).toContain(pt ? "Plano às 7:00" : "Plan at 7:00 AM");
    expect(container.textContent).toContain(pt ? "Até lá, o dia está livre." : "Until then, the day is free.");
    expect(container.querySelector('[role="progressbar"]')).toBeNull();
  });

  it("gives no clock time once the plan time has passed with no plan", () => {
    vi.setSystemTime("2030-01-15T10:00:00Z"); // 07:00 in the Home
    show(locale, dayPlan({ planned: false, mine: [], energy: null }));
    expect(container.textContent).toContain(pt ? "Plano a caminho" : "Plan on the way");
    expect(container.textContent).toContain(pt ? "Ele sai em instantes." : "It comes out in a few minutes.");
    expect(container.textContent).not.toContain("7:00");
  });

  it("draws nothing before the Day Plan has been read", () => {
    show(locale, null);
    expect(container.innerHTML).toBe("");
  });
});
