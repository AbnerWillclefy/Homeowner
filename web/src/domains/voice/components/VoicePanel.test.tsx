// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enUS } from "../../../shared/i18n/catalogs/en-US";
import { ptBR } from "../../../shared/i18n/catalogs/pt-BR";
import { I18nContext, type I18n } from "../../../shared/i18n/context";
import { createTranslate, type Catalogs } from "../../../shared/i18n/translate";
import type { Voice } from "../hooks/useVoice";
import type { SendResult } from "../logic/apply";
import { VoicePanel } from "./VoicePanel";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const translate = createTranslate({ "en-US": enUS, "pt-BR": ptBR } as Catalogs);
const i18n: I18n = { locale: "pt-BR", setLocale: () => {}, t: (key, params) => translate("pt-BR", key, params) };

let container: HTMLElement;
let root: Root;
beforeEach(() => {
  // The Sheet below the tablet breakpoint is a drawer, which reads the viewport and watches its size.
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

const show = (state: Partial<Voice["state"]>) => {
  const voice = { state, timer: { kind: "idle" }, isOpen: true, remaining: null, heard: "", actions: [], residents: {}, who: () => "" } as unknown as Voice;
  act(() => root.render(createElement(I18nContext.Provider, { value: i18n }, createElement(VoicePanel, { voice, returnFocusRef: { current: null } }))));
};
const line = () => [...document.querySelectorAll('[role="status"]')].map((p) => p.textContent).find((text) => text?.startsWith("Feito"));

describe("the results line", () => {
  const ok: SendResult = { kind: "ok" };
  const failed: SendResult = { kind: "failed", reason: "error" };
  it.each([
    ["only how many when every action is done", [ok, ok], "Feito: 2."],
    ["what failed and that the conversation starts over", [ok, failed], "Feito: 1. Não foi possível: 1. A conversa recomeça e o histórico foi limpo."],
  ])("says %s", (_name, results, text) => {
    show({ kind: "results", actions: [], results });
    expect(line()).toBe(text);
  });

  it("is not there while the app listens", () => {
    show({ kind: "listening" } as Partial<Voice["state"]>);
    expect(line()).toBeUndefined();
  });
});
