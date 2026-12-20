// @vitest-environment jsdom
import { act, createElement, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ShellContext } from "../../../app/components/ShellContext";
import { enUS } from "../../../shared/i18n/catalogs/en-US";
import { ptBR } from "../../../shared/i18n/catalogs/pt-BR";
import { I18nContext, type I18n } from "../../../shared/i18n/context";
import type { Locale } from "../../../shared/i18n/locales";
import { createTranslate, type Catalogs } from "../../../shared/i18n/translate";
import { createTestQueryClient } from "../../../shared/query/testing";
import { QueryClientProvider } from "@tanstack/react-query";
import type { Away, Profile, SetAwayResult, WriteResult } from "../api/api";
import { profileKey } from "../api/queries";
import { AwayCard } from "./AwayCard";
import { MeAway } from "./MeAway";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const translate = createTranslate({ "en-US": enUS, "pt-BR": ptBR } as Catalogs);
const TODAY = "2030-01-15";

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
  vi.unstubAllGlobals();
});

const i18n = (locale: Locale): I18n => ({ locale, setLocale: () => {}, t: (key, params) => translate(locale, key, params) });

function show(away: Away | null, { locale = "pt-BR" as Locale, offline = false, onSave = vi.fn(async (): Promise<SetAwayResult> => ({ kind: "ok" })), onClear = vi.fn(async (): Promise<WriteResult> => ({ kind: "ok" })) } = {}) {
  const render = (a: Away | null) =>
    act(() =>
      root.render(createElement(I18nContext.Provider, { value: i18n(locale) }, createElement(AwayCard, { away: a, today: TODAY, offline, onSave, onClear }))),
    );
  render(away);
  return { onSave, onClear, render };
}

const button = (name: string) => [...container.querySelectorAll("button")].find((b) => b.textContent === name)!;
function input(label: string): HTMLInputElement {
  const wrapper = [...container.querySelectorAll("label")].find((l) => l.textContent?.startsWith(label));
  return (wrapper?.control ?? container.querySelector(`#${wrapper?.htmlFor}`)) as HTMLInputElement;
}
async function click(el: HTMLElement) {
  await act(async () => el.click());
}
async function type(el: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("AwayCard", () => {
  it("none: says no Day Plan is proposed and no points are lost, and the dates stay private", () => {
    show(null);
    expect(container.textContent).toContain(ptBR["away.none"]);
    expect(container.textContent).toContain("nenhum plano do dia é proposto e você não perde pontos");
    expect(button(ptBR["away.mark"])).toBeDefined();
    expect(container.textContent).not.toContain(ptBR["away.badge.current"]);
  });

  it("says the same in English", () => {
    show(null, { locale: "en-US" });
    expect(container.textContent).toContain("no day plan is proposed and you lose no points");
  });

  it("none → save → upcoming: sends the two dates, closes the editor and returns focus to the opener", async () => {
    const { onSave, render } = show(null);
    await click(button(ptBR["away.mark"]));
    expect(input(ptBR["away.from"]).value).toBe(TODAY);
    await type(input(ptBR["away.from"]), "2030-01-20");
    await type(input(ptBR["away.to"]), "2030-01-30");
    await click(button(ptBR["away.save"]));
    expect(onSave).toHaveBeenCalledWith("2030-01-20", "2030-01-30");
    expect(container.querySelector("input")).toBeNull();
    render({ startsOn: "2030-01-20", endsOn: "2030-01-30" });
    expect(container.textContent).toContain("De 20/01 até 30/01");
    expect(container.textContent).toContain(ptBR["away.badge.upcoming"]);
    expect(document.activeElement).toBe(button(ptBR["away.change"]));
  });

  it("shows English dates month first", () => {
    show({ startsOn: "2030-01-20", endsOn: "2030-02-03" }, { locale: "en-US" });
    expect(container.textContent).toContain("From 01/20 to 02/03");
  });

  it("current: locks the start and the PUT carries the stored start with the new end", async () => {
    const { onSave } = show({ startsOn: "2030-01-10", endsOn: "2030-01-20" });
    expect(container.textContent).toContain("Você está ausente até 20/01");
    expect(container.textContent).toContain(ptBR["away.badge.current"]);
    await click(button(ptBR["away.changeEnd"]));
    expect(input(ptBR["away.from"]).disabled).toBe(true);
    await type(input(ptBR["away.to"]), "2030-01-25");
    await click(button(ptBR["away.save"]));
    expect(onSave).toHaveBeenCalledWith("2030-01-10", "2030-01-25");
  });

  it("a period starting today is current, one starting tomorrow is upcoming", () => {
    show({ startsOn: TODAY, endsOn: "2030-01-20" });
    expect(container.textContent).toContain(ptBR["away.badge.current"]);
    show({ startsOn: "2030-01-16", endsOn: "2030-01-20" });
    expect(container.textContent).toContain(ptBR["away.badge.upcoming"]);
  });

  it.each([
    ["away_end_before_start", "away.to", "away.error.endBeforeStart"],
    ["away_start_in_past", "away.from", "away.error.startInPast"],
  ] as const)("shows %s by its field in both locales and waits for the next edit", async (code, labelKey, messageKey) => {
    for (const locale of ["pt-BR", "en-US"] as const) {
      const catalog = locale === "pt-BR" ? ptBR : enUS;
      const { onSave } = show(null, { locale, onSave: vi.fn(async (): Promise<SetAwayResult> => ({ kind: code })) });
      await click(button(catalog["away.mark"]));
      await click(button(catalog["away.save"]));
      expect(onSave).toHaveBeenCalledTimes(1);
      const field = input(catalog[labelKey]);
      expect(field.getAttribute("aria-invalid")).toBe("true");
      const described = field.getAttribute("aria-describedby")!.split(" ").map((id) => document.getElementById(id)?.textContent ?? "");
      expect(described.join(" ")).toContain(catalog[messageKey]);
      expect(button(catalog["away.save"]).disabled).toBe(true);
      await type(input(catalog["away.to"]), "2030-02-01");
      expect(container.textContent).not.toContain(catalog[messageKey]);
      expect(button(catalog["away.save"]).disabled).toBe(false);
      await act(async () => root.unmount());
      root = createRoot(container);
    }
  });

  it("clear: the quiet action sends DELETE and focus goes to the main action", async () => {
    const { onClear, render } = show({ startsOn: "2030-01-20", endsOn: "2030-01-30" });
    await click(button(ptBR["away.remove"]));
    expect(onClear).toHaveBeenCalledTimes(1);
    render(null);
    expect(document.activeElement).toBe(button(ptBR["away.mark"]));
  });

  it("a current period is ended with its own label", () => {
    show({ startsOn: "2030-01-10", endsOn: "2030-01-20" });
    expect(button(ptBR["away.end"])).toBeDefined();
  });

  it("a failed save says so and keeps the editor open", async () => {
    const { onSave } = show(null, { onSave: vi.fn(async (): Promise<SetAwayResult> => ({ kind: "offline" })) });
    await click(button(ptBR["away.mark"]));
    await click(button(ptBR["away.save"]));
    expect(container.querySelector("[role=alert]")?.textContent).toBe(ptBR["away.saveFailed"]);
    expect(container.querySelector("input")).not.toBeNull();
    expect(button(ptBR["away.save"]).disabled).toBe(false);
    await click(button(ptBR["away.save"]));
    expect(onSave).toHaveBeenCalledTimes(2);
  });

  it("a failed save then Cancel leaves no alert", async () => {
    show(null, { onSave: vi.fn(async (): Promise<SetAwayResult> => ({ kind: "error" })) });
    await click(button(ptBR["away.mark"]));
    await click(button(ptBR["away.save"]));
    await click(button(ptBR["away.cancel"]));
    expect(container.querySelector("[role=alert]")).toBeNull();
  });

  it("a failed clear then a successful one leaves no alert", async () => {
    const onClear = vi.fn<() => Promise<WriteResult>>().mockResolvedValueOnce({ kind: "error" }).mockResolvedValue({ kind: "ok" });
    show({ startsOn: "2030-01-20", endsOn: "2030-01-30" }, { onClear });
    await click(button(ptBR["away.remove"]));
    expect(container.querySelector("[role=alert]")).not.toBeNull();
    await click(button(ptBR["away.remove"]));
    expect(container.querySelector("[role=alert]")).toBeNull();
  });

  it("a failed clear says so", async () => {
    show({ startsOn: "2030-01-20", endsOn: "2030-01-30" }, { onClear: vi.fn(async (): Promise<WriteResult> => ({ kind: "error" })) });
    await click(button(ptBR["away.remove"]));
    expect(container.querySelector("[role=alert]")?.textContent).toBe(ptBR["away.saveFailed"]);
  });

  it("offline disables the actions", () => {
    show({ startsOn: "2030-01-20", endsOn: "2030-01-30" }, { offline: true });
    expect(button(ptBR["away.change"]).disabled).toBe(true);
    expect(button(ptBR["away.remove"]).disabled).toBe(true);
  });

  it("offline while editing disables Save and says so", async () => {
    show(null);
    await click(button(ptBR["away.mark"]));
    expect(button(ptBR["away.save"]).disabled).toBe(false);
    act(() => root.render(createElement(I18nContext.Provider, { value: i18n("pt-BR") }, createElement(AwayCard, { away: null, today: TODAY, offline: true, onSave: vi.fn(), onClear: vi.fn() }))));
    expect(button(ptBR["away.save"]).disabled).toBe(true);
    expect(container.textContent).toContain(ptBR["away.offline"]);
  });

  it("Cancel closes the editor without saving", async () => {
    const { onSave } = show(null);
    await click(button(ptBR["away.mark"]));
    await click(button(ptBR["away.cancel"]));
    expect(onSave).not.toHaveBeenCalled();
    expect(container.querySelector("input")).toBeNull();
    expect(document.activeElement).toBe(button(ptBR["away.mark"]));
  });
});

describe("MeAway", () => {
  type Shell = NonNullable<ComponentProps<typeof ShellContext.Provider>["value"]>;

  it("decides current from the Home's date, not the device's", () => {
    // Device: 15 Jan 23:30 UTC. Tokyo's Home is already on 16 Jan, so a period starting the 16th is current.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2030-01-15T23:30:00Z") });
    const client = createTestQueryClient();
    const profile = { baseline: {}, preferences: {}, restrictions: [], away: { startsOn: "2030-01-16", endsOn: "2030-01-20" } } as unknown as Profile;
    client.setQueryData(profileKey, profile);
    const shell = { home: { state: { kind: "ready", home: { timezone: "Asia/Tokyo" } } } } as unknown as Shell;
    act(() =>
      root.render(
        createElement(
          QueryClientProvider,
          { client },
          createElement(I18nContext.Provider, { value: i18n("pt-BR") }, createElement(ShellContext.Provider, { value: shell }, createElement(MeAway))),
        ),
      ),
    );
    expect(container.textContent).toContain(ptBR["away.badge.current"]);
  });
});
