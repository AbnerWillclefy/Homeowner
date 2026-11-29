// @vitest-environment jsdom
import { act, createElement, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ShellContext } from "../../../app/components/ShellContext";
import { enUS } from "../../../shared/i18n/catalogs/en-US";
import { ptBR } from "../../../shared/i18n/catalogs/pt-BR";
import { I18nContext, type I18n } from "../../../shared/i18n/context";
import { PageLoading } from "../../../shared/ui/PageLoading";
import { createTranslate, type Catalogs } from "../../../shared/i18n/translate";
import { dayPlan, task } from "../testing/fixtures";
import { TodaySection } from "./TodaySection";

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

type Shell = NonNullable<ComponentProps<typeof ShellContext.Provider>["value"]>;

function show(others: ReturnType<typeof dayPlan>["others"]) {
  const shell = { home: { state: { kind: "loading" } }, residents: { byResidentId: () => undefined } } as unknown as Shell;
  const i18n: I18n = { locale: "en-US", setLocale: () => {}, t: (key, params) => translate("en-US", key, params) };
  const day = {
    state: { kind: "ready", plan: dayPlan({ others }) },
    refreshing: false,
    acting: null,
    notice: null,
    changed: 0,
    reload: vi.fn(),
    run: vi.fn(),
    acceptAll: vi.fn(),
    answerSwap: vi.fn(),
    offerSwap: vi.fn(),
  } as never;
  act(() =>
    root.render(
      createElement(
        I18nContext.Provider,
        { value: i18n },
        createElement(
          ShellContext.Provider,
          { value: shell },
          createElement(
            PageLoading,
            { message: "", children: null },
            createElement(TodaySection, { day, note: null, headingId: "h", headingRef: { current: null } }),
          ),
        ),
      ),
    ),
  );
}

const OTHERS_HEADING = enUS["dayplan.others.heading" as keyof typeof enUS] as string;
const finished = { residentId: "r1", tasks: [], done: [{ id: "d1", choreName: "Dishes", completedAt: "2026-10-11T10:00:00Z" }] };

describe("TodaySection other Residents", () => {
  it("hides the section when the only other Resident has no open Tasks", () => {
    show([finished] as never);
    expect(OTHERS_HEADING).toBeTruthy();
    expect(container.textContent).not.toContain(OTHERS_HEADING);
  });

  it("shows the section for a Resident with open Tasks", () => {
    show([finished, { residentId: "r2", tasks: [task("t1")], done: [] }] as never);
    expect(container.textContent).toContain(OTHERS_HEADING);
  });
});
