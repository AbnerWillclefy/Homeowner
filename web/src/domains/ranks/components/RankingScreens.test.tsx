// @vitest-environment jsdom
import { act, createElement, type ComponentProps, type ReactNode } from "react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ShellContext } from "../../../app/components/ShellContext";
import { RANKING_NICKNAME_LINK_ID } from "../../../app/logic/meRows";
import { NICKNAME_PATH, RANKING_PATH } from "../../../app/logic/routes";
import { ptBR } from "../../../shared/i18n/catalogs/pt-BR";
import { enUS } from "../../../shared/i18n/catalogs/en-US";
import { I18nContext, type I18n } from "../../../shared/i18n/context";
import type { Locale } from "../../../shared/i18n/locales";
import { createTranslate, type Catalogs } from "../../../shared/i18n/translate";
import { renderWithQueryClient, type Rendered } from "../../../shared/query/testing";
import { ToastContext, type Toasts } from "../../../shared/ui/useToast";
import { meKey } from "../../auth/api/queries";
import type { Me } from "../../auth/api/meApi";
import { useMe } from "../../profile/hooks/useMe";
import type { DeleteNicknameResult, PutNicknameResult, Rank, Ranking, RankingResult, RankingRow } from "../api/api";

const getRanking = vi.fn<() => Promise<RankingResult>>();
const putNickname = vi.fn<(nickname: string) => Promise<PutNicknameResult>>();
const deleteNickname = vi.fn<() => Promise<DeleteNicknameResult>>();
vi.mock("../api/api", async (original) => ({
  ...(await original<object>()),
  getRanking: () => getRanking(),
  putNickname: (nickname: string) => putNickname(nickname),
  deleteNickname: () => deleteNickname(),
}));
const { RankingPage } = await import("./RankingPage");
const { NicknamePage } = await import("./NicknamePage");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const translate = createTranslate({ "en-US": enUS, "pt-BR": ptBR } as Catalogs);

const ME: Me = { id: "u1", email: "abner@example.com", displayName: "Abner", name: "Abner", photoUrl: null, initials: "A", avatarTone: "kitchen", nickname: null };
const RANK: Rank = { points: 6500, tier: "gold", nextTier: "platinum", toNextTier: 1740, protectedUntil: null, seenTier: "gold" };
const row = (position: number, nickname: string, tier: RankingRow["tier"], points: number, you = false): RankingRow => ({ position, nickname, tier, points, you });
const TOP: RankingRow[] = [row(1, "Marina", "diamond", 12480), row(2, "CasaLimpa", "diamond", 11905), row(3, "Zé do Rodo", "diamond", 10240), row(4, "Bia", "platinum", 8730)];
const OWN = row(7, "Abner", "gold", 6500, true);
const OUTSIDE = row(312, "Abner", "gold", 3120, true);

let rendered: Rendered | undefined;
let toasts: Parameters<Toasts["show"]>[0][] = [];
let online = true;

beforeEach(() => {
  getRanking.mockReset();
  putNickname.mockReset();
  deleteNickname.mockReset();
  toasts = [];
  online = true;
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online);
});
afterEach(() => {
  rendered?.unmount();
  rendered = undefined;
  vi.restoreAllMocks();
});

const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 30))));
const goOffline = () => act(async () => { online = false; window.dispatchEvent(new Event("offline")); });

type Shell = NonNullable<ComponentProps<typeof ShellContext.Provider>["value"]>;
/** The Shell as the app mounts it: the real `useMe` over the query cache, so a write is seen by the screens. */
function TestShell({ rank, children }: { rank: Rank | null; children?: ReactNode }) {
  const me = useMe();
  const value = { me, rank: { rank, loading: false } } as unknown as Shell;
  return createElement(ShellContext.Provider, { value }, children);
}
function Where() {
  return createElement("output", { "data-testid": "where" }, useLocation().pathname);
}

async function mount({ nickname = null, ranking, path = RANKING_PATH, locale = "pt-BR", rank = RANK }: { nickname?: string | null; ranking?: Ranking | "fail"; path?: string; locale?: Locale; rank?: Rank | null } = {}) {
  if (ranking === "fail") getRanking.mockResolvedValue({ kind: "error" });
  else if (ranking) getRanking.mockResolvedValue({ kind: "ok", ranking });
  const i18n: I18n = { locale, setLocale: () => {}, t: (key, params) => translate(locale, key, params) };
  const show = (request: Parameters<Toasts["show"]>[0]) => (toasts.push(request), toasts.length);
  rendered = renderWithQueryClient(
    createElement(
      MemoryRouter,
      { initialEntries: [path] },
      createElement(
        I18nContext.Provider,
        { value: i18n },
        createElement(
          ToastContext.Provider,
          { value: { show, dismiss: () => {} } },
          createElement(
            TestShell,
            { rank },
            createElement(Routes, null, createElement(Route, { path: RANKING_PATH, element: createElement(RankingPage) }), createElement(Route, { path: NICKNAME_PATH, element: createElement(NicknamePage) })),
            createElement(Where),
          ),
        ),
      ),
    ),
  );
  // The shell's `me` is read from the cache the launch filled.
  act(() => rendered!.client.setQueryData(meKey, { ...ME, nickname }));
  await settle();
}

const text = () => document.body.textContent ?? "";
const where = () => document.querySelector("[data-testid=where]")!.textContent;
const h1s = () => [...document.querySelectorAll("h1")].map((h) => h.textContent);
const rows = () => [...document.querySelectorAll<HTMLElement>("ul[aria-label=Ranking] > li")];
const button = (name: string | RegExp) => [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => (typeof name === "string" ? b.textContent === name : name.test(b.textContent ?? "")))!;
const link = (name: string) => [...document.querySelectorAll<HTMLAnchorElement>("a")].find((a) => a.textContent === name);
const click = (el: Element) => act(async () => el.dispatchEvent(new MouseEvent("click", { bubbles: true })));
const field = () => document.querySelector<HTMLInputElement>("input")!;
async function type(value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field(), value);
    field().dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("the ranking, not opted in", () => {
  it("shows the invitation and no own row, no position and no way to leave", async () => {
    await mount({ ranking: { rows: TOP, me: null } });
    expect(text()).toContain(ptBR["ranking.invite.title"]);
    expect(text()).toContain(ptBR["ranking.invite.text"]);
    expect(link(ptBR["ranking.invite.action"])?.getAttribute("href")).toBe(NICKNAME_PATH);
    expect(rows().map((r) => r.querySelector("[data-slot=row], span")?.textContent)).toHaveLength(4);
    expect(rows().some((r) => r.textContent?.includes(ptBR["ranking.you"]))).toBe(false);
    expect(text()).not.toContain(ptBR["ranking.standing.label"]);
    expect(link(ptBR["ranking.manage"])).toBeUndefined();
    expect(h1s()).toEqual(["Ranking"]);
  });

  it("says nobody else joined when the list is empty", async () => {
    await mount({ ranking: { rows: [], me: null } });
    expect(text()).toContain(ptBR["ranking.alone"]);
    expect(rows()).toHaveLength(0);
  });
});

describe("the ranking, opted in", () => {
  it("highlights the own row in the list, in place, and shows the position and the way up", async () => {
    await mount({ nickname: "Abner", ranking: { rows: [...TOP, OWN], me: OWN } });
    const own = rows().filter((r) => r.textContent?.includes(ptBR["ranking.you"]));
    expect(own).toHaveLength(1);
    expect(rows().indexOf(own[0]!)).toBe(4);
    expect(own[0]!.className).toContain("bg-brand-soft");
    expect(rows().filter((r) => r.className.includes("bg-brand-soft"))).toHaveLength(1);
    expect(rows().some((r) => r.getAttribute("aria-hidden") === "true")).toBe(false);
    expect(text()).toContain("7º");
    expect(text()).toContain("6.500 pontos · faltam 1.740 pontos para Platina");
    expect(link(ptBR["ranking.manage"])?.getAttribute("href")).toBe(NICKNAME_PATH);
    expect(text()).not.toContain(ptBR["ranking.invite.title"]);
  });

  it("shows the own row apart, after a gap, when it is outside the top 50", async () => {
    await mount({ nickname: "Abner", ranking: { rows: TOP, me: OUTSIDE } });
    const all = rows();
    expect(all).toHaveLength(6);
    expect(all[4]!.getAttribute("aria-hidden")).toBe("true");
    expect(all[4]!.textContent).toBe("···");
    expect(all[5]!.textContent).toContain(ptBR["ranking.you"]);
    expect(all[5]!.className).toContain("bg-brand-soft");
    expect(all[5]!.textContent).toContain("312");
    expect(text()).toContain("312º");
  });

  it("draws tied positions as given", async () => {
    await mount({ nickname: "Abner", ranking: { rows: [row(1, "Marina", "diamond", 9), row(2, "Ana", "gold", 8), row(2, "Bia", "gold", 8), row(4, "Caio", "gold", 7, false), row(5, "Abner", "gold", 6, true)], me: row(5, "Abner", "gold", 6, true) } });
    expect(rows().map((r) => /^(\d+)/.exec(r.textContent!)![1])).toEqual(["1", "2", "2", "4", "5"]);
  });

  it("says one resident when only the own row is in the list", async () => {
    await mount({ nickname: "Abner", ranking: { rows: [row(1, "Abner", "gold", 6500, true)], me: row(1, "Abner", "gold", 6500, true) } });
    expect(text()).toContain(ptBR["ranking.list.alone"]);
    expect(text()).toContain(ptBR["ranking.alone"]);
  });

  it("says the same in English, with ordinal places", async () => {
    await mount({ locale: "en-US", nickname: "Abner", ranking: { rows: TOP, me: OUTSIDE } });
    expect(text()).toContain("312th");
    expect(text()).toContain("You");
    expect(text()).toContain("3,120 points · 1,740 points to Platinum");
    expect(h1s()).toEqual(["Ranking"]);
  });

  it("at the top tier, says so instead of a way up", async () => {
    await mount({ nickname: "Abner", rank: { points: 9420, tier: "diamond", nextTier: null, toNextTier: null, protectedUntil: null, seenTier: "diamond" }, ranking: { rows: TOP, me: row(9, "Abner", "diamond", 9420, true) } });
    expect(text()).toContain(`9.420 pontos · ${ptBR["rank.chip.sub.max"]}`);
    expect(document.querySelector("[role=progressbar]")).toBeNull();
  });
});

describe("the ranking, reading", () => {
  it("a failed read shows its alert and Retry in its own block, and leaves the invitation and the title alone", async () => {
    await mount({ ranking: "fail" });
    expect(document.querySelector("[role=alert]")?.textContent).toBe(ptBR["ranking.error"]);
    expect(button(ptBR["ranking.retry"])).toBeDefined();
    expect(text()).toContain(ptBR["ranking.invite.title"]);
    expect(rows()).toHaveLength(0);
    expect(h1s()).toEqual(["Ranking"]);
    getRanking.mockResolvedValue({ kind: "ok", ranking: { rows: TOP, me: null } });
    await click(button(ptBR["ranking.retry"]));
    await settle();
    expect(getRanking).toHaveBeenCalledTimes(2);
    expect(rows()).toHaveLength(4);
    expect(document.querySelector("[role=alert]")).toBeNull();
  });

  it("a failed read, opted in, hides the place and the way to the form, which need the list", async () => {
    await mount({ nickname: "Abner", ranking: "fail" });
    expect(text()).not.toContain(ptBR["ranking.standing.label"]);
    expect(link(ptBR["ranking.manage"])).toBeUndefined();
    expect(button(ptBR["ranking.retry"])).toBeDefined();
    expect(h1s()).toEqual(["Ranking"]);
  });

  it("offline, keeps the list and says when it was read", async () => {
    await mount({ nickname: "Abner", ranking: { rows: TOP, me: OUTSIDE } });
    expect(text()).not.toContain("Sem conexão");
    await goOffline();
    expect(document.querySelector("[role=status]")?.textContent).toMatch(/^Sem conexão\. Mostrando o ranking de \d{2}:\d{2}\.$/);
    expect(rows()).toHaveLength(6);
  });

  it("keeps one h1 while the ranking loads", async () => {
    getRanking.mockReturnValue(new Promise(() => {}));
    await mount({ nickname: "Abner" });
    expect(h1s()).toEqual(["Ranking"]);
  });
});

describe("the nickname form, joining", () => {
  const join = () => mount({ nickname: null, path: NICKNAME_PATH, ranking: { rows: TOP, me: null } });

  it("asks for a nickname, says what becomes public and what never does, and offers Agora não", async () => {
    await join();
    expect(h1s()).toEqual([ptBR["nickname.title.join"]]);
    expect(document.querySelectorAll("ul")[1]!.textContent).toBe("Seu apelidoSeu nívelSeus pontosSua posição");
    expect(text()).toContain(ptBR["nickname.private"]);
    expect(button(ptBR["nickname.join"]).disabled).toBe(true);
    expect(link(ptBR["nickname.notNow"])?.getAttribute("href")).toBe(RANKING_PATH);
    expect(button(ptBR["nickname.leave"])).toBeUndefined();
    expect(field().value).toBe("");
    expect(document.querySelector("[role=alert]")).toBeNull();
  });

  it("opts in with the trimmed nickname, writes it to the cache once confirmed, and returns to the ranking", async () => {
    putNickname.mockResolvedValue({ kind: "ok", nickname: "LavaTudo" });
    await join();
    await type("  LavaTudo  ");
    expect(text()).toContain("LavaTudo");
    await click(button(ptBR["nickname.join"]));
    await settle();
    expect(putNickname).toHaveBeenCalledExactlyOnceWith("LavaTudo");
    expect(rendered!.client.getQueryData<Me>(meKey)?.nickname).toBe("LavaTudo");
    expect(where()).toBe(RANKING_PATH);
  });

  it("returns focus to the link that opened the form", async () => {
    putNickname.mockResolvedValue({ kind: "ok", nickname: "LavaTudo" });
    await join();
    await type("LavaTudo");
    await click(button(ptBR["nickname.join"]));
    await settle();
    await vi.waitFor(() => expect(document.activeElement?.id).toBe(RANKING_NICKNAME_LINK_ID));
  });

  it.each([
    ["Ab", ptBR["nickname.error.short"]],
    ["A".repeat(21), ptBR["nickname.error.long"]],
  ])("%j shows its message by the field and disables Save, and sends nothing", async (value, message) => {
    await join();
    await type(value);
    expect(document.querySelector("[role=alert]")?.textContent).toBe(message);
    expect(field().getAttribute("aria-invalid")).toBe("true");
    expect(button(ptBR["nickname.join"]).disabled).toBe(true);
    expect(putNickname).not.toHaveBeenCalled();
  });

  it("counts code points, not UTF-16 units: 20 emoji fit", async () => {
    await join();
    await type("😀".repeat(20));
    expect(text()).toContain("20/20");
    expect(button(ptBR["nickname.join"]).disabled).toBe(false);
    await type("😀".repeat(21));
    expect(button(ptBR["nickname.join"]).disabled).toBe(true);
  });

  it("shows nickname_taken by the field, holds Save until the next edit, and keeps what was typed", async () => {
    putNickname.mockResolvedValue({ kind: "nickname_taken" });
    await join();
    await type("Marina");
    await click(button(ptBR["nickname.join"]));
    await settle();
    expect(document.querySelector("[role=alert]")?.textContent).toBe(ptBR["nickname.error.taken"]);
    expect(field().value).toBe("Marina");
    expect(button(ptBR["nickname.join"]).disabled).toBe(true);
    expect(rendered!.client.getQueryData<Me>(meKey)?.nickname).toBeNull();
    expect(where()).toBe(NICKNAME_PATH);
    await type("Marina2");
    expect(document.querySelector("[role=alert]")).toBeNull();
    expect(button(ptBR["nickname.join"]).disabled).toBe(false);
  });

  it.each([
    ["nickname_invalid", ptBR["nickname.error.invalid"]],
    ["nickname_too_short", ptBR["nickname.error.short"]],
    ["nickname_too_long", ptBR["nickname.error.long"]],
  ] as const)("shows the API's %s by the field", async (kind, message) => {
    putNickname.mockResolvedValue({ kind });
    await join();
    await type("Abner\u0007");
    await click(button(ptBR["nickname.join"]));
    await settle();
    expect(document.querySelector("[role=alert]")?.textContent).toBe(message);
    expect(text()).toContain("Abner□");
  });

  it("a failed send says so, keeps the nickname and lets Save try again at once", async () => {
    putNickname.mockResolvedValueOnce({ kind: "offline" }).mockResolvedValueOnce({ kind: "ok", nickname: "LavaTudo" });
    await join();
    await type("LavaTudo");
    await click(button(ptBR["nickname.join"]));
    await settle();
    expect(document.querySelector("[role=alert]")?.textContent).toBe(ptBR["nickname.error.failed"]);
    expect(field().value).toBe("LavaTudo");
    expect(button(ptBR["nickname.join"]).disabled).toBe(false);
    await click(button(ptBR["nickname.join"]));
    await settle();
    expect(putNickname).toHaveBeenCalledTimes(2);
    expect(where()).toBe(RANKING_PATH);
  });

  it("while the write is in flight Save says so, cannot be sent twice and the field stays focusable", async () => {
    let answer!: (result: PutNicknameResult) => void;
    putNickname.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await join();
    await type("LavaTudo");
    await click(button(ptBR["nickname.join"]));
    expect(button(ptBR["nickname.saving"]).getAttribute("aria-disabled")).toBe("true");
    expect(field().readOnly).toBe(true);
    expect(field().disabled).toBe(false);
    await act(async () => void field().form!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    expect(putNickname).toHaveBeenCalledTimes(1);
    await act(async () => answer({ kind: "nickname_taken" }));
    await settle();
    expect(button(ptBR["nickname.join"])).toBeDefined();
  });

  it("offline, says so and disables every write", async () => {
    await join();
    await type("LavaTudo");
    await goOffline();
    expect(document.querySelector("[role=status]")?.textContent).toBe(ptBR["nickname.offline"]);
    expect(button(ptBR["nickname.join"]).disabled).toBe(true);
    await act(async () => void field().form!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    expect(putNickname).not.toHaveBeenCalled();
  });

  it("previews the row as everyone sees it, with a control character drawn as a box", async () => {
    await join();
    await type("Abner\u0007");
    const preview = document.querySelectorAll("ul")[0]!;
    expect(preview.textContent).toBe("?Abner□Ouro6.500");
  });

  it("says it in English", async () => {
    await mount({ locale: "en-US", nickname: null, path: NICKNAME_PATH, ranking: { rows: TOP, me: null } });
    expect(h1s()).toEqual(["Pick a nickname"]);
    expect(button("Join the ranking")).toBeDefined();
    expect(link("Not now")).toBeDefined();
  });
});

describe("the nickname form, renaming and leaving", () => {
  const rename = () => mount({ nickname: "Abner", path: NICKNAME_PATH, ranking: { rows: [...TOP, OWN], me: OWN } });

  it("pre-fills the current nickname and offers Salvar and Sair do ranking", async () => {
    await rename();
    expect(h1s()).toEqual([ptBR["nickname.title.rename"]]);
    expect(field().value).toBe("Abner");
    expect(button(ptBR["nickname.save"])).toBeDefined();
    expect(button(ptBR["nickname.leave"])).toBeDefined();
    expect(link(ptBR["nickname.notNow"])).toBeUndefined();
  });

  it("renames: sends the new nickname and puts the confirmed one in the cache", async () => {
    putNickname.mockResolvedValue({ kind: "ok", nickname: "Abner2" });
    await rename();
    await type("Abner2");
    await click(button(ptBR["nickname.save"]));
    await settle();
    expect(putNickname).toHaveBeenCalledExactlyOnceWith("Abner2");
    expect(rendered!.client.getQueryData<Me>(meKey)?.nickname).toBe("Abner2");
    expect(where()).toBe(RANKING_PATH);
  });

  it("opts out with no confirmation: the own row disappears, the invitation is back and Seu apelido ficou livre is said", async () => {
    deleteNickname.mockImplementation(async () => {
      getRanking.mockResolvedValue({ kind: "ok", ranking: { rows: TOP, me: null } });
      return { kind: "ok" };
    });
    await rename();
    await click(button(ptBR["nickname.leave"]));
    await settle();
    expect(deleteNickname).toHaveBeenCalledTimes(1);
    expect(toasts).toEqual([{ tone: "success", messageKey: "ranking.left" }]);
    expect(where()).toBe(RANKING_PATH);
    expect(rendered!.client.getQueryData<Me>(meKey)?.nickname).toBeNull();
    expect(rows().some((r) => r.textContent?.includes(ptBR["ranking.you"]))).toBe(false);
    expect(text()).toContain(ptBR["ranking.invite.title"]);
    expect(text()).not.toContain(ptBR["ranking.standing.label"]);
    await vi.waitFor(() => expect(document.activeElement?.id).toBe(RANKING_NICKNAME_LINK_ID));
  });

  it("a refused opt-out keeps the nickname and says it could not be done", async () => {
    deleteNickname.mockResolvedValue({ kind: "error" });
    await rename();
    await click(button(ptBR["nickname.leave"]));
    await settle();
    expect(rendered!.client.getQueryData<Me>(meKey)?.nickname).toBe("Abner");
    expect(where()).toBe(NICKNAME_PATH);
    expect(toasts).toEqual([]);
    expect(text()).toContain(ptBR["nickname.error.leave"]);
    expect(document.querySelector("input")?.getAttribute("aria-invalid")).not.toBe("true");
  });

  it("offline, disables Salvar and Sair do ranking", async () => {
    await rename();
    await goOffline();
    expect(button(ptBR["nickname.save"]).disabled).toBe(true);
    expect(button(ptBR["nickname.leave"]).disabled).toBe(true);
    await click(button(ptBR["nickname.leave"]));
    expect(deleteNickname).not.toHaveBeenCalled();
  });

  it("while leaving, Salvar and Sair wait", async () => {
    let answer!: (result: DeleteNicknameResult) => void;
    deleteNickname.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await rename();
    await click(button(ptBR["nickname.leave"]));
    expect(button(ptBR["nickname.save"]).disabled).toBe(true);
    expect(button(ptBR["nickname.leave"]).getAttribute("aria-disabled")).toBe("true");
    await act(async () => answer({ kind: "error" }));
    await settle();
  });
});
