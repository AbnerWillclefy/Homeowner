// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { enUS } from "../../../shared/i18n/catalogs/en-US";
import { I18nContext } from "../../../shared/i18n/context";
import { createTranslate, type Catalogs } from "../../../shared/i18n/translate";
import { ThemeContext } from "../../../shared/theme/context";
import { EntrySettings } from "./EntrySettings";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const translate = createTranslate({ "en-US": enUS, "pt-BR": enUS } as Catalogs);
const container = document.createElement("div");
document.body.append(container);
const root = createRoot(container);
afterEach(() => act(() => root.render(null)));

it("folds language and theme under a closed Settings, and applies a pick at once", () => {
  const setLocale = vi.fn();
  const setChoice = vi.fn();
  act(() =>
    root.render(
      createElement(
        I18nContext.Provider,
        { value: { locale: "en-US", setLocale, t: (key, params) => translate("en-US", key, params) } },
        createElement(ThemeContext.Provider, { value: { choice: "system", applied: "dark", setChoice } }, createElement(EntrySettings)),
      ),
    ),
  );
  const details = container.querySelector("details")!;
  expect(details.open).toBe(false);
  expect(details.querySelector("summary")!.textContent).toBe("Settings");
  const radio = (name: string) => [...details.querySelectorAll<HTMLElement>('[role="radio"]')].find((r) => r.textContent === name)!;
  act(() => radio("Dark").click());
  act(() => radio("Português").click());
  expect(setChoice).toHaveBeenCalledWith("dark");
  expect(setLocale).toHaveBeenCalledWith("pt-BR");
});
