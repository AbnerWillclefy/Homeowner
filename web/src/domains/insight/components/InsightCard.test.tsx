// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enUS } from "../../../shared/i18n/catalogs/en-US";
import { ptBR } from "../../../shared/i18n/catalogs/pt-BR";
import { I18nContext, type I18n } from "../../../shared/i18n/context";
import type { Locale } from "../../../shared/i18n/locales";
import { createTranslate, type Catalogs } from "../../../shared/i18n/translate";
import { createTestQueryClient } from "../../../shared/query/testing";
import type { DismissResult, Insight } from "../api/api";
import { currentInsightKey, insightHistoryKey } from "../api/queries";

const calls: string[] = [];
const dismissInsight = vi.fn<(weekStart: string) => Promise<DismissResult>>();
vi.mock("../api/api", () => ({
  dismissInsight: (weekStart: string) => {
    calls.push("dismiss");
    return dismissInsight(weekStart);
  },
}));
vi.mock("../../../shared/undo/useUndoable", () => ({
  useUndoFlush: () => async () => void calls.push("flush"),
}));

const { InsightCard } = await import("./InsightCard");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const translate = createTranslate({ "en-US": enUS, "pt-BR": ptBR } as Catalogs);

const INSIGHT: Insight = {
  weekStart: "2026-11-17",
  weekEnd: "2026-11-23",
  summary: { "en-US": "Last week you finished 18 of 24 tasks.", "pt-BR": "Na semana passada vocês concluíram 18 de 24 tarefas." },
  recommendation: { "en-US": "How about Laundry on Wednesday?", "pt-BR": "Que tal Roupas na quarta?" },
  dismissed: false,
  createdAt: "2026-11-24T07:00:00Z",
};

let container: HTMLElement;
let root: Root;
let online = true;
beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  online = true;
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online);
  dismissInsight.mockReset();
  calls.length = 0;
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

function show(locale: Locale, insight: Insight = INSIGHT, onDismissed: () => void = () => {}) {
  const client = createTestQueryClient();
  client.setQueryData(currentInsightKey, insight);
  const i18n: I18n = { locale, setLocale: () => {}, t: (key, params) => translate(locale, key, params) };
  act(() =>
    root.render(createElement(QueryClientProvider, { client }, createElement(I18nContext.Provider, { value: i18n }, createElement(InsightCard, { insight, onDismissed })))),
  );
  return client;
}

const button = () => container.querySelector("button");
const click = async () => {
  await act(async () => button()!.click());
};

describe("InsightCard", () => {
  it.each([
    ["pt-BR", "Resumo da semana", "17 a 23 de nov.", INSIGHT.summary["pt-BR"], INSIGHT.recommendation["pt-BR"]],
    ["en-US", "Weekly insight", "Nov 17 to 23", INSIGHT.summary["en-US"], INSIGHT.recommendation["en-US"]],
  ] as const)("shows the text for %s", (locale, label, week, summary, recommendation) => {
    show(locale);
    const text = container.textContent;
    expect(text).toContain(label);
    expect(container.querySelector("h2")?.textContent).toBe(week);
    expect(text).toContain(summary);
    expect(text).toContain(recommendation);
    // The other language's text is not on screen.
    expect(text).not.toContain(locale === "pt-BR" ? INSIGHT.summary["en-US"] : INSIGHT.summary["pt-BR"]);
  });

  it("names the card by its heading and holds one control, the dismiss, with a name that says which week", () => {
    show("pt-BR");
    expect(container.querySelector("[data-slot=card]")?.getAttribute("aria-labelledby")).toBe(container.querySelector("h2")?.id);
    expect(container.querySelectorAll("button, a")).toHaveLength(1);
    expect(button()?.getAttribute("aria-label")).toBe("Dispensar o resumo da semana de 17 a 23 de novembro");
  });

  it("sends a held write first, then dismisses the week, drops it from the cache and reports it", async () => {
    dismissInsight.mockResolvedValue({ kind: "ok" });
    const onDismissed = vi.fn();
    const client = show("pt-BR", INSIGHT, onDismissed);
    client.setQueryData(insightHistoryKey, { pages: [], pageParams: [] });
    await click();
    expect(client.getQueryState(insightHistoryKey)?.isInvalidated).toBe(true);
    expect(calls).toEqual(["flush", "dismiss"]);
    expect(dismissInsight).toHaveBeenCalledWith("2026-11-17");
    expect(client.getQueryData(currentInsightKey)).toBeNull();
    expect(onDismissed).toHaveBeenCalledOnce();
  });

  it("shows the dismissing status while the call is in flight and ignores a second tap", async () => {
    let finish!: (result: DismissResult) => void;
    dismissInsight.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    show("en-US");
    const dismiss = button()!;
    await act(async () => {
      dismiss.click();
      dismiss.click();
    });
    expect(container.querySelector("[role=status]")?.getAttribute("aria-label")).toBe("Dismissing the insight");
    expect(button()).toBeNull();
    expect(container.querySelector("[data-slot=card]")?.getAttribute("aria-busy")).toBe("true");
    await act(async () => finish({ kind: "error" }));
    expect(dismissInsight).toHaveBeenCalledOnce();
  });

  it.each([{ kind: "error" }, { kind: "offline" }, { kind: "not-signed-in" }] as const)("keeps the card and says so when the dismiss answers %o", async (result) => {
    dismissInsight.mockResolvedValue(result);
    const onDismissed = vi.fn();
    const client = show("pt-BR", INSIGHT, onDismissed);
    await click();
    expect(container.querySelector("[role=alert]")?.textContent).toBe("Não deu para dispensar. Tente de novo.");
    expect(container.textContent).toContain(INSIGHT.summary["pt-BR"]);
    expect(client.getQueryData(currentInsightKey)).toEqual(INSIGHT);
    expect(onDismissed).not.toHaveBeenCalled();
    expect(button()?.disabled).toBe(false);
  });

  it("clears the error on the next try", async () => {
    dismissInsight.mockResolvedValueOnce({ kind: "error" }).mockResolvedValueOnce({ kind: "ok" });
    show("pt-BR");
    await click();
    expect(container.querySelector("[role=alert]")).not.toBeNull();
    await click();
    expect(container.querySelector("[role=alert]")).toBeNull();
  });

  it("disables the dismiss offline, says why, and sends nothing", async () => {
    online = false;
    show("pt-BR");
    expect(button()?.disabled).toBe(true);
    expect(button()?.getAttribute("aria-label")).toContain("(sem conexão)");
    expect(container.textContent).toContain("Sem conexão, dispensar volta quando a internet voltar.");
    await click();
    expect(dismissInsight).not.toHaveBeenCalled();
  });

  it("shows no offline hint while online", () => {
    show("pt-BR");
    expect(container.textContent).not.toContain("Sem conexão");
  });

  it("renders model text as literal text, never as HTML", () => {
    show("en-US", { ...INSIGHT, summary: { "en-US": "<b>x</b>", "pt-BR": "<b>x</b>" }, recommendation: { "en-US": "<img src=x onerror=alert(1)>", "pt-BR": "y" } });
    expect(container.querySelector("b, img")).toBeNull();
    expect(container.textContent).toContain("<b>x</b>");
    expect(container.textContent).toContain("<img src=x onerror=alert(1)>");
  });
});
