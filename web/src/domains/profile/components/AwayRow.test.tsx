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
import { AwayRow } from "./AwayRow";
import { MeAway } from "./MeAway";
import { deleteAway, putAway } from "../api/api";

vi.mock("../api/api", async (original) => ({ ...(await original<typeof import("../api/api")>()), putAway: vi.fn(async () => ({ kind: "ok" })), deleteAway: vi.fn(async () => ({ kind: "ok" })) }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const translate = createTranslate({ "en-US": enUS, "pt-BR": ptBR } as Catalogs);
const TODAY = "2030-01-15";

let container: HTMLElement;
let root: Root;
beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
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

type Props = { locale?: Locale; offline?: boolean; onSave?: (s: string, e: string) => Promise<SetAwayResult>; onClear?: () => Promise<WriteResult> };
function show(away: Away | null, { locale = "pt-BR", offline = false, onSave = vi.fn(async (): Promise<SetAwayResult> => ({ kind: "ok" })), onClear = vi.fn(async (): Promise<WriteResult> => ({ kind: "ok" })) }: Props = {}) {
  const render = (a: Away | null, off = offline) =>
    act(() => root.render(createElement(I18nContext.Provider, { value: i18n(locale) }, createElement(AwayRow, { away: a, today: TODAY, offline: off, onSave, onClear }))));
  render(away);
  return { onSave, onClear, render };
}

const row = () => container.querySelector<HTMLButtonElement>("button[aria-haspopup=dialog]")!;
const sheet = () => document.querySelector("[role=dialog]");
const button = (name: string) => [...document.querySelectorAll("button")].find((b) => b.textContent === name)!;
function input(label: string): HTMLInputElement {
  const wrapper = [...document.querySelectorAll("label")].find((l) => l.textContent?.startsWith(label));
  return (wrapper?.control ?? document.querySelector(`#${wrapper?.htmlFor}`)) as HTMLInputElement;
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
const open = () => click(row());
const frame = () => act(() => new Promise<void>((done) => requestAnimationFrame(() => done())));

describe("AwayRow", () => {
  it("none: a row with the none caption, no Sheet and no region", () => {
    show(null);
    expect(row().textContent).toContain(ptBR["away.title"]);
    expect(row().textContent).toContain(ptBR["away.row.none"]);
    expect(container.querySelector("[role=region]")).toBeNull();
    expect(sheet()).toBeNull();
  });

  it("captions a scheduled and a running period, with English dates month first", () => {
    show({ startsOn: "2030-01-20", endsOn: "2030-01-30" });
    expect(row().textContent).toContain("De 20/01 até 30/01");
    show({ startsOn: "2030-01-10", endsOn: "2030-01-20" });
    expect(row().textContent).toContain("Você está ausente até 20/01");
    show({ startsOn: "2030-01-20", endsOn: "2030-02-03" }, { locale: "en-US" });
    expect(row().textContent).toContain("From 01/20 to 02/03");
  });

  it("a period starting today is running, one starting tomorrow is scheduled", () => {
    show({ startsOn: TODAY, endsOn: "2030-01-20" });
    expect(row().textContent).toContain("Você está ausente");
    show({ startsOn: "2030-01-16", endsOn: "2030-01-20" });
    expect(row().textContent).toContain("De 16/01");
  });

  it("says in the Sheet that no day plan is proposed, and that the dates stay private", async () => {
    show(null);
    await open();
    expect(sheet()!.textContent).toContain("Sem plano do dia e sem perder pontos");
    expect(sheet()!.textContent).toContain(ptBR["away.promise"]);
  });

  it("none, Save: sends the two dates, closes the Sheet and returns focus to the row", async () => {
    const { onSave } = show(null);
    await open();
    expect(input(ptBR["away.from"]).value).toBe(TODAY);
    expect(document.querySelectorAll("button")).not.toContain(button(ptBR["away.remove"]));
    await type(input(ptBR["away.from"]), "2030-01-20");
    await type(input(ptBR["away.to"]), "2030-01-30");
    await click(button(ptBR["away.save"]));
    expect(onSave).toHaveBeenCalledWith("2030-01-20", "2030-01-30");
    expect(sheet()).toBeNull();
    await frame();
    expect(document.activeElement).toBe(row());
  });

  it("running: the start is read-only with its hint, and Save sends the stored start with the new end", async () => {
    const { onSave } = show({ startsOn: "2030-01-10", endsOn: "2030-01-20" });
    await open();
    expect(input(ptBR["away.from"]).readOnly).toBe(true);
    expect(input(ptBR["away.from"]).disabled).toBe(false);
    expect(sheet()!.textContent).toContain(ptBR["away.locked"]);
    await type(input(ptBR["away.to"]), "2030-01-25");
    await click(button(ptBR["away.save"]));
    expect(onSave).toHaveBeenCalledWith("2030-01-10", "2030-01-25");
  });

  it("scheduled: the start is editable and has no hint", async () => {
    show({ startsOn: "2030-01-20", endsOn: "2030-01-30" });
    await open();
    expect(input(ptBR["away.from"]).readOnly).toBe(false);
    expect(sheet()!.textContent).not.toContain(ptBR["away.locked"]);
  });

  it.each([
    ["away_end_before_start", "away.to", "away.error.endBeforeStart"],
    ["away_start_in_past", "away.from", "away.error.startInPast"],
  ] as const)("shows %s by its field in both locales, keeps what was typed and waits for the next edit", async (code, labelKey, messageKey) => {
    for (const locale of ["pt-BR", "en-US"] as const) {
      const catalog = locale === "pt-BR" ? ptBR : enUS;
      const { onSave } = show(null, { locale, onSave: vi.fn(async (): Promise<SetAwayResult> => ({ kind: code })) });
      await open();
      await type(input(catalog["away.to"]), "2030-01-18");
      await click(button(catalog["away.save"]));
      expect(onSave).toHaveBeenCalledTimes(1);
      const field = input(catalog[labelKey]);
      expect(field.getAttribute("aria-invalid")).toBe("true");
      const described = field.getAttribute("aria-describedby")!.split(" ").map((id) => document.getElementById(id)?.textContent ?? "");
      expect(described.join(" ")).toContain(catalog[messageKey]);
      expect(input(catalog["away.to"]).value).toBe("2030-01-18");
      expect(button(catalog["away.save"]).disabled).toBe(true);
      await type(input(catalog["away.to"]), "2030-02-01");
      expect(sheet()!.textContent).not.toContain(catalog[messageKey]);
      expect(button(catalog["away.save"]).disabled).toBe(false);
      await act(async () => root.unmount());
      root = createRoot(container);
    }
  });

  it("a failed save says so, keeps the Sheet and the typed dates, and can be retried at once", async () => {
    const { onSave } = show(null, { onSave: vi.fn(async (): Promise<SetAwayResult> => ({ kind: "offline" })) });
    await open();
    await type(input(ptBR["away.to"]), "2030-01-18");
    await click(button(ptBR["away.save"]));
    expect(sheet()!.querySelector("[role=alert]")?.textContent).toBe(ptBR["away.saveFailed"]);
    expect(input(ptBR["away.to"]).value).toBe("2030-01-18");
    expect(button(ptBR["away.save"]).disabled).toBe(false);
    await click(button(ptBR["away.save"]));
    expect(onSave).toHaveBeenCalledTimes(2);
  });

  it("Remover sends the clear and closes the Sheet; Encerrar is its label on a running period", async () => {
    const { onClear } = show({ startsOn: "2030-01-20", endsOn: "2030-01-30" });
    await open();
    await click(button(ptBR["away.remove"]));
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(sheet()).toBeNull();
    show({ startsOn: "2030-01-10", endsOn: "2030-01-20" });
    await open();
    expect(button(ptBR["away.end"])).toBeDefined();
  });

  it("a failed Remover says so, keeps the Sheet open, and a later success clears the alert", async () => {
    const onClear = vi.fn<() => Promise<WriteResult>>().mockResolvedValueOnce({ kind: "error" }).mockResolvedValue({ kind: "ok" });
    show({ startsOn: "2030-01-20", endsOn: "2030-01-30" }, { onClear });
    await open();
    await click(button(ptBR["away.remove"]));
    expect(sheet()!.querySelector("[role=alert]")?.textContent).toBe(ptBR["away.saveFailed"]);
    await click(button(ptBR["away.remove"]));
    expect(sheet()).toBeNull();
  });

  it("the row stays enabled offline; in the Sheet Save and Remover wait and the note shows", async () => {
    const { render } = show({ startsOn: "2030-01-20", endsOn: "2030-01-30" }, { offline: true });
    expect(row().disabled).toBe(false);
    await open();
    expect(button(ptBR["away.save"]).disabled).toBe(true);
    expect(button(ptBR["away.remove"]).disabled).toBe(true);
    expect(sheet()!.querySelector("[role=status]")?.textContent).toBe(ptBR["away.offline"]);
    render({ startsOn: "2030-01-20", endsOn: "2030-01-30" }, false);
    expect(button(ptBR["away.save"]).disabled).toBe(false);
    expect(sheet()!.querySelector("[role=status]")).toBeNull();
  });

  it("while a write is in flight Save says Salvando, Remover waits and the Sheet cannot be closed", async () => {
    let finish: (r: SetAwayResult) => void = () => {};
    show(null, { onSave: () => new Promise<SetAwayResult>((done) => (finish = done)) });
    await open();
    await click(button(ptBR["away.save"]));
    expect(button(ptBR["away.saving"]).disabled).toBe(true);
    expect(button(ptBR["me.sheet.close"]).disabled).toBe(true);
    await act(async () => finish({ kind: "ok" }));
    expect(sheet()).toBeNull();
  });

  it("the ✕ closes the Sheet without saving, drops what was typed and puts focus back on the row", async () => {
    const { onSave } = show(null);
    await open();
    await type(input(ptBR["away.to"]), "2030-01-18");
    await click(button(ptBR["me.sheet.close"]));
    expect(onSave).not.toHaveBeenCalled();
    expect(sheet()).toBeNull();
    await frame();
    expect(document.activeElement).toBe(row());
    await open();
    expect(input(ptBR["away.to"]).value).toBe(TODAY);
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
    expect(row().textContent).toContain("Você está ausente até 20/01");
  });

  function mountMeAway(away: Away | null) {
    const client = createTestQueryClient();
    client.setQueryData(profileKey, { baseline: {}, preferences: {}, restrictions: [], away } as unknown as Profile);
    const shell = { home: { state: { kind: "ready", home: { timezone: "UTC" } } } } as unknown as Shell;
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2030-01-15T12:00:00Z") });
    act(() =>
      root.render(
        createElement(
          QueryClientProvider,
          { client },
          createElement(I18nContext.Provider, { value: i18n("pt-BR") }, createElement(ShellContext.Provider, { value: shell }, createElement(MeAway))),
        ),
      ),
    );
  }

  it("the caption follows a save and a removal without a refetch", async () => {
    mountMeAway(null);
    expect(row().textContent).toContain(ptBR["away.row.none"]);
    await open();
    await type(input(ptBR["away.from"]), "2030-01-20");
    await type(input(ptBR["away.to"]), "2030-01-30");
    await click(button(ptBR["away.save"]));
    expect(putAway).toHaveBeenCalledWith("2030-01-20", "2030-01-30");
    expect(row().textContent).toContain("De 20/01 até 30/01");
    await open();
    await click(button(ptBR["away.remove"]));
    expect(deleteAway).toHaveBeenCalledTimes(1);
    expect(row().textContent).toContain(ptBR["away.row.none"]);
  });
});
