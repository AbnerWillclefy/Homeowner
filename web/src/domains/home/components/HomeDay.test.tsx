// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enUS } from "../../../shared/i18n/catalogs/en-US";
import { ptBR } from "../../../shared/i18n/catalogs/pt-BR";
import { I18nContext, type I18n } from "../../../shared/i18n/context";
import { createTranslate, type Catalogs } from "../../../shared/i18n/translate";
import { PageLoading } from "../../../shared/ui/PageLoading";
import { createTestQueryClient } from "../../../shared/query/testing";
import { chore } from "../../chores/testing/fixtures";
import type { Insight } from "../../insight/api/api";

// A plan with a Task of yours, which is all HomeDay itself reads of it; `EMPTY_PLAN` has none anywhere.
const PLAN = { date: "2026-11-25", mine: [{}], others: [], pool: [], doneToday: [] };
const EMPTY_PLAN = { ...PLAN, mine: [] };
const day = vi.hoisted(() => ({ mineHeading: true, state: { kind: "ready" } as { kind: string; plan?: object } }));
const { listChores, navigate } = vi.hoisted(() => ({ listChores: vi.fn(), navigate: vi.fn() }));
vi.mock("../../chores/api/api", () => ({ listChores }));
vi.mock("react-router", () => ({ useNavigate: () => navigate }));
const useDayPlan = vi.hoisted(() => vi.fn());
vi.mock("../../dayplan/hooks/useDayPlan", () => ({ useDayPlan }));
vi.mock("../../dayplan/components/TodayHero", () => ({ TodayHero: () => createElement("div", { "data-testid": "hero" }) }));
vi.mock("../../dayplan/components/TodaySection", () => ({
  MINE_HEADING_ID: "today-mine-heading",
  TodaySection: () => createElement("section", { "data-testid": "tasks" }, day.mineHeading ? createElement("h2", { id: "today-mine-heading" }, "Suas tarefas") : null),
}));
vi.mock("../../../app/components/TodayTools", () => ({ TodayTools: () => null }));
vi.mock("../../../app/components/ShellContext", () => ({ useShell: () => ({ home: { state: { kind: "ready", home: { timezone: "America/Sao_Paulo" } } } }) }));
const { dismissInsight, getCurrentInsight } = vi.hoisted(() => ({ dismissInsight: vi.fn(), getCurrentInsight: vi.fn() }));
vi.mock("../../insight/api/api", async (importOriginal) => ({ ...(await importOriginal<object>()), dismissInsight, getCurrentInsight }));

const { HomeDay } = await import("./HomeDay");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const translate = createTranslate({ "en-US": enUS, "pt-BR": ptBR } as Catalogs);
const i18n: I18n = { locale: "pt-BR", setLocale: () => {}, t: (key, params) => translate("pt-BR", key, params) };

const INSIGHT: Insight = {
  weekStart: "2026-11-17",
  weekEnd: "2026-11-23",
  summary: { "en-US": "Summary", "pt-BR": "Resumo da semana passada" },
  recommendation: { "en-US": "Idea", "pt-BR": "Ideia" },
  dismissed: false,
  createdAt: "2026-11-24T07:00:00Z",
};

let container: HTMLElement;
let root: Root;
beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  day.mineHeading = true;
  day.state = { kind: "ready", plan: PLAN };
  useDayPlan.mockReset().mockImplementation(() => ({ state: day.state, refreshing: false, updatedAt: 0 }));
  listChores.mockReset();
  navigate.mockReset();
  dismissInsight.mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

/** Mounts Today over a cache where the insight read is `insight` (an entry or null), or has failed (`"failed"`) or is still out (`"loading"`). */
async function show(insight: Insight | null | "failed" | "loading", client = createTestQueryClient()) {
  client.setDefaultOptions({ queries: { ...client.getDefaultOptions().queries, retry: false } });
  // The real query runs, so a failed read goes through `ApiFailure` and the view state like it does in the app.
  getCurrentInsight.mockImplementation(() =>
    insight === "loading" ? new Promise(() => {}) : Promise.resolve(insight === "failed" ? { kind: "error" } : { kind: "ok", insight }),
  );
  await act(async () =>
    root.render(createElement(QueryClientProvider, { client }, createElement(I18nContext.Provider, { value: i18n }, createElement(PageLoading, { message: "", children: createElement(HomeDay) })))),
  );
  // Lets the query client's batched notifications (a zero-delay timer) reach React.
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 5)));
  return client;
}

describe("HomeDay's header", () => {
  it("draws the logo, hides the h1 that names the screen, and draws no date", async () => {
    await show(null);
    const header = container.querySelector("[data-slot=page-header]")!;
    expect(header.textContent).toContain("homeowner");
    const h1 = header.querySelector("h1")!;
    expect(h1.textContent).toBe(ptBR["nav.today"]);
    expect(h1.className).toContain("sr-only");
    expect(container.textContent).not.toContain("Quarta, 25 de novembro");
    expect(container.textContent).not.toContain("25 de novembro");
  });
});

describe("HomeDay and the weekly insight", () => {
  it("shows the card between the hero and the Task lists", async () => {
    await show(INSIGHT);
    const order = [...container.querySelectorAll("[data-testid=hero], [data-slot=card], [data-testid=tasks]")].map((el) => el.getAttribute("data-testid") ?? "card");
    expect(order).toEqual(["hero", "card", "tasks"]);
  });

  it("shows no card when the read gives null", async () => {
    await show(null);
    expect(container.querySelector("[data-slot=card]")).toBeNull();
    expect(container.querySelector("[data-testid=tasks]")).not.toBeNull();
  });

  it("shows the rest of Today, with no card and no alert, when the insight read fails", async () => {
    await show("failed");
    expect(container.querySelector("[data-testid=hero]")).not.toBeNull();
    expect(container.querySelector("[data-testid=tasks]")).not.toBeNull();
    expect(container.querySelector("[data-slot=card], [role=alert]")).toBeNull();
  });

  it("holds the skeleton, and none of Today's cards, while the insight read is out", async () => {
    await show("loading");
    expect(container.querySelector("[data-testid=hero]")).toBeNull();
    expect(container.querySelector("[data-testid=tasks]")).toBeNull();
  });

  it("moves focus to the Suas tarefas heading once the card is dismissed", async () => {
    dismissInsight.mockResolvedValue({ kind: "ok" });
    await show(INSIGHT);
    await act(async () => container.querySelector("button")!.click());
    expect(container.querySelector("[data-slot=card]")).toBeNull();
    expect(document.activeElement?.id).toBe("today-mine-heading");
  });

  it("moves focus to the page title when the day has no Suas tarefas heading", async () => {
    dismissInsight.mockResolvedValue({ kind: "ok" });
    day.mineHeading = false;
    await show(INSIGHT);
    await act(async () => container.querySelector("button")!.click());
    expect(document.activeElement?.id).toBe("today-heading");
    expect(document.activeElement?.isConnected).toBe(true);
  });
});

describe("HomeDay and the Home's midnight", () => {
  it("gives the Day Plan the Home's zone, which its held writes are sent by", async () => {
    await show(null);
    expect(useDayPlan).toHaveBeenLastCalledWith("America/Sao_Paulo");
  });
});

describe("HomeDay in a Home with no Chores", () => {
  const sections = () => container.querySelectorAll("[data-testid=hero], [data-testid=tasks]").length;
  const button = () => [...container.querySelectorAll("button")].find((b) => b.textContent === ptBR["chores.empty.suggest"]);

  beforeEach(() => {
    day.state = { kind: "ready", plan: EMPTY_PLAN };
  });

  it("says so in place of the hero and the Task lists, and leads to the Catalog", async () => {
    listChores.mockResolvedValue({ kind: "ok", chores: [] });
    await show(null);
    expect(container.textContent).toContain(ptBR["today.noChores.title"]);
    expect(sections()).toBe(0);
    await act(async () => button()!.click());
    expect(navigate).toHaveBeenCalledWith("/chores/catalog");
  });

  it("shows the empty day as before in a Home with Chores", async () => {
    listChores.mockResolvedValue({ kind: "ok", chores: [chore("chore-1", "Wash")] });
    await show(null);
    expect(sections()).toBe(2);
    expect(button()).toBeUndefined();
  });

  it("holds the skeleton while the Chores are read", async () => {
    listChores.mockReturnValue(new Promise(() => {}));
    await show(null);
    expect(sections()).toBe(0);
    expect(button()).toBeUndefined();
  });

  it("keeps Today on screen, with no skeleton, when a later plan has no Task and the Chores are being read", async () => {
    listChores.mockReturnValue(new Promise(() => {}));
    day.state = { kind: "ready", plan: PLAN };
    const client = await show(null);
    day.state = { kind: "ready", plan: EMPTY_PLAN };
    await show(null, client);
    expect(listChores).toHaveBeenCalled();
    expect(sections()).toBe(2);
  });

  it("asks for no Chores when the plan has a Task", async () => {
    day.state = { kind: "ready", plan: PLAN };
    await show(null);
    expect(listChores).not.toHaveBeenCalled();
    expect(sections()).toBe(2);
  });
});
