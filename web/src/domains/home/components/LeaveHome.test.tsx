// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enUS } from "../../../shared/i18n/catalogs/en-US";
import { ptBR } from "../../../shared/i18n/catalogs/pt-BR";
import { I18nContext, type I18n } from "../../../shared/i18n/context";
import { createTranslate, type Catalogs } from "../../../shared/i18n/translate";

vi.mock("../hooks/useLeaveHome", () => ({ useLeaveHome: () => ({ state: { kind: "confirming" }, open: () => {}, cancel: () => {}, confirm: async () => {} }) }));

const { LeaveHome } = await import("./LeaveHome");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const translate = createTranslate({ "en-US": enUS, "pt-BR": ptBR } as Catalogs);
const i18n: I18n = { locale: "pt-BR", setLocale: () => {}, t: (key, params) => translate("pt-BR", key, params) };
const LAST = "Você é o último morador deste lar. Ao sair, o lar, os afazeres e o histórico são apagados de vez.";

let container: HTMLElement;
let root: Root;
beforeEach(() => {
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

/** The paragraphs of the open Dialog's description, in reading order. */
const paragraphs = (housemates: { name: string }[]) => {
  act(() => root.render(createElement(I18nContext.Provider, { value: i18n }, createElement(LeaveHome, { homeId: "h1", onLeft: () => {}, onMoved: () => {}, housemates }))));
  return [...document.querySelectorAll('[data-slot="dialog"] p')].map((p) => p.textContent);
};

describe("LeaveHome", () => {
  it("tells the last Resident first, as a fact, that the Home is deleted", () => {
    expect(paragraphs([])).toEqual([LAST]);
  });

  it("names the one other Resident and says nothing of deleting the Home", () => {
    expect(paragraphs([{ name: "Ana" }])).toEqual(["Isto não dá para desfazer. Para voltar, Ana precisa te convidar de novo."]);
  });
});
