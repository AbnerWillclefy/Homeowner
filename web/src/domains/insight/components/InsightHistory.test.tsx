// @vitest-environment jsdom
import { act, createElement } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enUS } from "../../../shared/i18n/catalogs/en-US";
import { ptBR } from "../../../shared/i18n/catalogs/pt-BR";
import { I18nContext, type I18n } from "../../../shared/i18n/context";
import { createTranslate, type Catalogs } from "../../../shared/i18n/translate";
import { renderWithQueryClient, type Rendered } from "../../../shared/query/testing";
import { insightHistoryKey } from "../api/queries";
import type { InsightEntry, InsightHistoryResult } from "../api/api";

const getInsightHistory = vi.fn<(before?: string) => Promise<InsightHistoryResult>>();
vi.mock("../api/api", async (original) => ({ ...(await original<object>()), getInsightHistory: (before?: string) => getInsightHistory(before) }));
const { InsightHistory } = await import("./InsightHistory");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const translate = createTranslate({ "en-US": enUS, "pt-BR": ptBR } as Catalogs);

/** The observers the page made, so a test can say "the end came into view" and see whether one is still watching. */
let observers: { callback: IntersectionObserverCallback; live: boolean }[] = [];
let rendered: Rendered | undefined;

beforeEach(() => {
  getInsightHistory.mockReset();
  observers = [];
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      readonly entry = { callback: undefined as unknown as IntersectionObserverCallback, live: true };
      constructor(callback: IntersectionObserverCallback) {
        this.entry.callback = callback;
        observers.push(this.entry);
      }
      observe() {}
      disconnect() {
        this.entry.live = false;
      }
    },
  );
  // Vaul and Radix call these; jsdom has none. A phone-wide screen, so the Sheet is a drawer.
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.hasPointerCapture ??= () => false;
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => {
  rendered?.unmount();
  rendered = undefined;
  vi.unstubAllGlobals();
});

const entry = (weekStart: string, weekEnd: string, summary: string, dismissed = false): InsightEntry => ({
  weekStart,
  weekEnd,
  summary: { "en-US": `EN ${summary}`, "pt-BR": `PT ${summary}` },
  recommendation: { "en-US": `EN idea for ${summary}`, "pt-BR": `PT ideia para ${summary}` },
  dismissed,
});
const NEWEST = entry("2030-01-07", "2030-01-13", "newest\nsecond line");
const DISMISSED = entry("2029-12-31", "2030-01-06", "dismissed", true);
const OLDEST = entry("2029-12-24", "2029-12-30", "oldest");

async function mount(locale: "en-US" | "pt-BR" = "en-US") {
  const i18n: I18n = { locale, setLocale: () => {}, t: (key, params) => translate(locale, key, params) };
  rendered = renderWithQueryClient(createElement(MemoryRouter, null, createElement(I18nContext.Provider, { value: i18n }, createElement(InsightHistory))));
  await settle();
}
const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 30))));
const rows = () => [...document.querySelectorAll<HTMLButtonElement>("ul button[aria-haspopup=dialog]")];
const button = (name: string | RegExp) => [...document.querySelectorAll("button")].find((b) => (typeof name === "string" ? b.textContent === name : name.test(b.textContent ?? "")))!;
const h1s = () => [...document.querySelectorAll("h1")].map((h) => h.textContent);
const click = (el: Element) => act(async () => el.dispatchEvent(new MouseEvent("click", { bubbles: true })));
const endInView = () => act(async () => observers.filter((o) => o.live).at(-1)!.callback([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));

describe("InsightHistory", () => {
  it("lists the weeks newest first as the API gives them, a dismissed one included, with the first line as caption", async () => {
    getInsightHistory.mockResolvedValue({ kind: "ok", entries: [NEWEST, DISMISSED, OLDEST], next: null });
    await mount();
    expect(rows().map((r) => r.textContent)).toEqual(["Jan 7 to 13EN newest", "Dec 31 to Jan 6EN dismissed", "Dec 24 to 30EN oldest"]);
    expect(h1s()).toEqual(["Weekly insights"]);
  });

  it("writes the weeks in the device language, pt-BR first", async () => {
    getInsightHistory.mockResolvedValue({ kind: "ok", entries: [NEWEST], next: null });
    await mount("pt-BR");
    expect(rows().map((r) => r.textContent)).toEqual(["7 a 13 de jan.PT newest"]);
    expect(h1s()).toEqual(["Resumos da semana"]);
  });

  it("loads the next page when the end comes into view, appends it, and stops watching once next is null", async () => {
    getInsightHistory.mockResolvedValueOnce({ kind: "ok", entries: [NEWEST], next: "2030-01-07" });
    getInsightHistory.mockResolvedValueOnce({ kind: "ok", entries: [OLDEST], next: null });
    await mount();
    expect(rows()).toHaveLength(1);
    expect(observers.some((o) => o.live)).toBe(true);
    await endInView();
    await settle();
    expect(getInsightHistory.mock.calls.map(([before]) => before)).toEqual([undefined, "2030-01-07"]);
    expect(rows().map((r) => r.textContent)).toEqual(["Jan 7 to 13EN newest", "Dec 24 to 30EN oldest"]);
    expect(observers.some((o) => o.live)).toBe(false);
  });

  it("shows the first-insight empty state, with the one h1", async () => {
    getInsightHistory.mockResolvedValue({ kind: "ok", entries: [], next: null });
    await mount();
    expect(document.body.textContent).toContain("Your first insight arrives on Monday.");
    expect(rows()).toHaveLength(0);
    expect(h1s()).toEqual(["Weekly insights"]);
  });

  it("shows a status and the one h1 while the first page loads", async () => {
    getInsightHistory.mockReturnValue(new Promise(() => {}));
    await mount();
    expect(document.querySelector("[data-skeleton=insights]")).toBeNull();
    await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 350))));
    expect(document.querySelector("[data-skeleton=insights]")).not.toBeNull();
    expect(document.querySelector("[role=status]")?.textContent).toBe("Loading insights");
    expect(h1s()).toEqual(["Weekly insights"]);
  });

  it("shows the header's refresh indicator while loaded weeks refetch", async () => {
    getInsightHistory.mockResolvedValueOnce({ kind: "ok", entries: [NEWEST], next: null });
    await mount();
    expect(document.querySelector("[data-slot=fetching] [role=img]")).toBeNull();
    getInsightHistory.mockReturnValue(new Promise(() => {}));
    await act(async () => void rendered!.client.invalidateQueries({ queryKey: insightHistoryKey }));
    // The refetch reaches the header through React Query's batched notify; flush it before the 300ms delay starts.
    await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))));
    await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 350))));
    expect(document.querySelector("[data-slot=fetching] [role=img]")?.getAttribute("aria-label")).toBe("Refreshing");
  });

  it("shows the alert with Retry when the first page fails, and Retry reads again", async () => {
    getInsightHistory.mockResolvedValueOnce({ kind: "error" });
    getInsightHistory.mockResolvedValueOnce({ kind: "ok", entries: [NEWEST], next: null });
    await mount();
    expect(document.querySelector("[role=alert]")?.textContent).toContain("Could not load the insights");
    expect(rows()).toHaveLength(0);
    expect(h1s()).toEqual(["Weekly insights"]);
    await click(button("Try again"));
    await settle();
    expect(getInsightHistory).toHaveBeenCalledTimes(2);
    expect(document.querySelector("[role=alert]")).toBeNull();
    expect(rows()).toHaveLength(1);
  });

  it("keeps the weeks on screen when a later page fails, and Retry loads that page", async () => {
    getInsightHistory.mockResolvedValueOnce({ kind: "ok", entries: [NEWEST], next: "2030-01-07" });
    getInsightHistory.mockResolvedValueOnce({ kind: "offline" });
    getInsightHistory.mockResolvedValueOnce({ kind: "ok", entries: [OLDEST], next: null });
    await mount();
    await endInView();
    await settle();
    expect(document.querySelector("[role=alert]")).not.toBeNull();
    expect(rows()).toHaveLength(1);
    await click(button("Try again"));
    await settle();
    expect(getInsightHistory.mock.calls.map(([before]) => before)).toEqual([undefined, "2030-01-07", "2030-01-07"]);
    expect(rows()).toHaveLength(2);
    expect(document.querySelector("[role=alert]")).toBeNull();
  });

  it.each([
    ["en-US", "Weekly insight", "EN newest\nsecond line", "EN idea for newest\nsecond line"],
    ["pt-BR", "Resumo da semana", "PT newest\nsecond line", "PT ideia para newest\nsecond line"],
  ] as const)("opens a week in full in %s, and Close returns focus to its row", async (locale, eyebrow, summary, idea) => {
    getInsightHistory.mockResolvedValue({ kind: "ok", entries: [NEWEST, OLDEST], next: null });
    await mount(locale);
    const row = rows()[0]!;
    row.focus();
    await click(row);
    await settle();
    const dialog = document.querySelector<HTMLElement>("[role=dialog]")!;
    expect(dialog.textContent).toContain(eyebrow);
    expect(dialog.textContent).toContain(summary);
    expect(dialog.textContent).toContain(idea);
    // The dialog is a section of the page: its heading sits below the page's h1, which stays the only one.
    expect(h1s()).toHaveLength(1);
    await click(dialog.querySelector("button")!);
    await settle();
    expect(document.querySelector("[role=dialog]")).toBeNull();
    expect(document.activeElement).toBe(rows()[0]);
  });
});
