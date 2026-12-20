// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enUS } from "../../../shared/i18n/catalogs/en-US";
import { I18nContext, type I18n } from "../../../shared/i18n/context";
import { createTranslate, type Catalogs } from "../../../shared/i18n/translate";
import { PageLoading } from "../../../shared/ui/PageLoading";
import type { ProfileState } from "../hooks/useProfile";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let state: ProfileState = { kind: "loading" };
vi.mock("../hooks/useProfile", () => ({ useProfile: () => ({ state, refreshing: false, retry: vi.fn(), setBaseline: vi.fn(), setPreference: vi.fn(), setRestricted: vi.fn() }) }));
const { MeProfile } = await import("./MeProfile");

const translate = createTranslate({ "en-US": enUS, "pt-BR": enUS } as Catalogs);
const i18n: I18n = { locale: "en-US", setLocale: () => {}, t: (key, params) => translate("en-US", key, params) };

let root: Root;
let host: HTMLElement;
beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  vi.unstubAllGlobals();
  act(() => root.unmount());
  host.remove();
});

const mount = (next: ProfileState) => {
  state = next;
  act(() => root.render(createElement(MemoryRouter, null, createElement(I18nContext.Provider, { value: i18n }, createElement(PageLoading, { message: "x", children: createElement(MeProfile) })))));
};
const insightsLink = () => host.querySelector<HTMLAnchorElement>('a[href="/me/insights"]');

describe("MeProfile's Weekly insights row", () => {
  it("is the last row after Restrictions when the details are ready", () => {
    mount({ kind: "ready", profile: { baseline: {}, preferences: {}, restrictions: [] } as never, categories: [], demands: [] });
    const titles = [...host.querySelectorAll("li")].map((li) => li.textContent);
    expect(titles).toHaveLength(4);
    expect(titles[3]).toContain("Weekly insights");
    expect(titles[3]).toContain("Every Monday");
    expect(insightsLink()?.id).toBe("me-insights-row");
  });

  it("stays alone under the alert when the details fail to load", () => {
    mount({ kind: "problem", problem: "error" } as ProfileState);
    expect(host.querySelector("[role=alert]")).not.toBeNull();
    expect([...host.querySelectorAll("li")]).toHaveLength(1);
    expect(insightsLink()).not.toBeNull();
  });

  it("is not shown while the details load", () => {
    mount({ kind: "loading" });
    expect(insightsLink()).toBeNull();
  });
});
