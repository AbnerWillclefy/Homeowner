// @vitest-environment jsdom
import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enUS } from "../../../shared/i18n/catalogs/en-US";
import { ptBR } from "../../../shared/i18n/catalogs/pt-BR";
import { I18nContext, type I18n } from "../../../shared/i18n/context";
import { createTranslate, type Catalogs } from "../../../shared/i18n/translate";
import { renderWithQueryClient, type Rendered } from "../../../shared/query/testing";
import { UndoContext } from "../../../shared/undo/undoContext";
import type { AcceptInviteResult, LookupInviteResult } from "../api/api";

const acceptInvite = vi.fn<() => Promise<AcceptInviteResult>>();
const lookupInvite = vi.fn<() => Promise<LookupInviteResult>>();
const getHome = vi.fn();
vi.mock("../api/api", async (importOriginal) => ({ ...(await importOriginal<object>()), acceptInvite: () => acceptInvite(), lookupInviteSignedIn: () => lookupInvite() }));
vi.mock("../../home/api/api", async (importOriginal) => ({ ...(await importOriginal<object>()), getHome: () => getHome() }));
const { JoinInvite } = await import("./JoinInvite");

const translate = createTranslate({ "en-US": enUS, "pt-BR": ptBR } as Catalogs);
const i18n: I18n = { locale: "pt-BR", setLocale: () => {}, t: (key, params) => translate("pt-BR", key, params) };

let view: Rendered;
const onDismiss = vi.fn();
const onFinished = vi.fn();

// Vaul and Radix call these; jsdom has none. A phone, so the Sheet is a drawer.
beforeEach(() => {
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.hasPointerCapture ??= () => false;
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  acceptInvite.mockReset();
  lookupInvite.mockReset().mockResolvedValue({ kind: "valid" } as LookupInviteResult);
  getHome.mockReset().mockResolvedValue({ kind: "none" });
  onDismiss.mockReset();
  onFinished.mockReset();
});
afterEach(() => {
  view.unmount();
  vi.unstubAllGlobals();
});

const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))));

async function open() {
  view = renderWithQueryClient(
    createElement(
      I18nContext.Provider,
      { value: i18n },
      createElement(UndoContext.Provider, { value: { flush: async () => {} } as never }, createElement(JoinInvite, { token: "abc", onDismiss, onFinished })),
    ),
  );
  await settle();
}

const sheet = () => document.querySelector<HTMLElement>('[role="dialog"]')!;
const title = () => sheet().querySelector("h2")!;
const button = (name: string) => [...sheet().querySelectorAll("button")].find((b) => b.textContent === name);
const click = async (name: string) => {
  await act(async () => button(name)!.click());
  await settle();
};
const escape = () => act(async () => void document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));

describe("JoinInvite", () => {
  it("takes Escape as not now while it asks", async () => {
    await open();
    await escape();
    expect(onDismiss).toHaveBeenCalled();
  });

  it("says a Resident of the Invite's Home already lives there, with no leave warning", async () => {
    getHome.mockResolvedValue({ kind: "ok" });
    lookupInvite.mockResolvedValue({ kind: "valid", livesHere: true } as LookupInviteResult);
    await open();
    expect(title().textContent).toBe(ptBR["invite.alreadyHere"]);
    expect(document.activeElement).toBe(title());
    expect([...sheet().querySelectorAll("button")].map((b) => b.textContent)).toEqual([ptBR["invite.dead.continue"]]);
    await click(ptBR["invite.dead.continue"]);
    expect(onDismiss).toHaveBeenCalled();
    expect(acceptInvite).not.toHaveBeenCalled();
    expect(onFinished).not.toHaveBeenCalled();
  });

  it("cannot be dismissed while joining", async () => {
    acceptInvite.mockReturnValue(new Promise(() => {}));
    await open();
    await click(ptBR["invite.join.submit"]);
    await escape();
    await act(async () => void document.querySelector('[data-slot="scrim"]')!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })));
    await settle();
    expect(onDismiss).not.toHaveBeenCalled();
    expect(button(ptBR["invite.join.pending"])!.getAttribute("aria-busy")).toBe("true");
    expect(button(ptBR["invite.join.dismiss"])!.disabled).toBe(true);
  });

  it("turns into the warning after a 409, in the same Sheet, with focus on its title", async () => {
    acceptInvite.mockResolvedValue({ kind: "would-leave" });
    await open();
    const before = sheet();
    await click(ptBR["invite.join.submit"]);
    expect(sheet()).toBe(before);
    expect(title().textContent).toBe(ptBR["invite.leave.heading"]);
    expect(document.activeElement).toBe(title());
  });

  it("explains an Invite that died while joining, with focus on its title", async () => {
    acceptInvite.mockResolvedValue({ kind: "used" });
    await open();
    await click(ptBR["invite.join.submit"]);
    expect(title().textContent).toBe(ptBR["invite.dead.heading"]);
    expect(document.activeElement).toBe(title());
    await click(ptBR["invite.dead.continue"]);
    expect(onDismiss).toHaveBeenCalled();
  });

  it("keeps the Invite and the retry after a failed leave", async () => {
    getHome.mockResolvedValue({ kind: "ok", home: {} });
    acceptInvite.mockResolvedValue({ kind: "offline" });
    await open();
    await click(ptBR["invite.leave.confirm"]);
    expect(sheet().querySelector('[role="alert"]')!.textContent).toBe(ptBR["invite.failure.offline"]);
    await click(ptBR["invite.leave.confirm"]);
    expect(acceptInvite).toHaveBeenCalledTimes(2);
    expect(onDismiss).not.toHaveBeenCalled();
    expect(onFinished).not.toHaveBeenCalled();
  });

  it("asks for the Home again from a failed load", async () => {
    getHome.mockResolvedValueOnce({ kind: "offline" });
    await open();
    expect(document.activeElement).toBe(title());
    await click(ptBR["invite.failure.retry"]);
    expect(title().textContent).toBe(ptBR["invite.join.heading"]);
  });

  it.each([
    ["loading", () => getHome.mockReturnValue(new Promise(() => {}))],
    ["ready", () => {}],
    ["warning", () => getHome.mockResolvedValue({ kind: "ok", home: {} })],
    ["load failed", () => getHome.mockResolvedValue({ kind: "error" })],
    ["dead", () => lookupInvite.mockResolvedValue({ kind: "expired" })],
  ])("has one heading, the Sheet's title (%s)", async (_, arrange) => {
    arrange();
    await open();
    const headings = sheet().querySelectorAll("h1, h2, h3, h4, h5, h6");
    expect(headings).toHaveLength(1);
    expect(sheet().getAttribute("aria-labelledby")).toBe(headings[0]!.id);
  });
});
