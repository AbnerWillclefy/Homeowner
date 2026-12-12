// @vitest-environment jsdom
import { act, createElement, useState, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ShellContext } from "../../../app/components/ShellContext";
import { enUS } from "../../../shared/i18n/catalogs/en-US";
import { ptBR } from "../../../shared/i18n/catalogs/pt-BR";
import { I18nContext, type I18n } from "../../../shared/i18n/context";
import { PageLoading } from "../../../shared/ui/PageLoading";
import { createTranslate, type Catalogs } from "../../../shared/i18n/translate";
import type { DayPlan } from "../api/api";
import { dayPlan, task } from "../testing/fixtures";
import { TodaySection } from "./TodaySection";

// The real Sheet needs a query client and vaul; this test is about OthersList keeping it mounted.
// Its own state, so a remount shows as a new number.
const counter = vi.hoisted(() => ({ mounts: 0 }));
vi.mock("./OtherTaskSheet", () => ({
  OtherTaskSheet: () => {
    const [n] = useState(() => ++counter.mounts);
    return createElement("div", { "data-slot": "sheet" }, `mount ${n}`);
  },
}));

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

const RESIDENTS = [
  { id: "ana", you: false, name: "Ana", initials: "AN", avatarTone: "kitchen", photoUrl: null },
  { id: "bia", you: false, name: "Bia", initials: "BI", avatarTone: "pets", photoUrl: null },
];

function show(plan: DayPlan, { offline = false, note = null, timezone }: { offline?: boolean; note?: "energy" | null; timezone?: string } = {}) {
  const shell = {
    home: { state: timezone ? { kind: "ready", home: { timezone } } : { kind: "loading" } },
    residents: { byResidentId: (id: string) => RESIDENTS.find((r) => r.id === id) },
  } as unknown as Shell;
  const i18n: I18n = { locale: "en-US", setLocale: () => {}, t: (key, params) => translate("en-US", key, params) };
  const day = {
    state: { kind: "ready", plan },
    refreshing: false,
    acting: null,
    notice: null,
    changed: 0,
    reload: vi.fn(),
    run: vi.fn(),
    acceptAll: vi.fn(),
  } as never;
  act(() =>
    root.render(
      createElement(
        MemoryRouter,
        null,
        createElement(
          I18nContext.Provider,
          { value: i18n },
          createElement(
            ShellContext.Provider,
            { value: shell },
            createElement(
              PageLoading,
              { message: "", children: null },
              createElement(TodaySection, { day, note, offline, headingId: "h", headingRef: { current: null } }),
            ),
          ),
        ),
      ),
    ),
  );
}

const done = (id: string, at: string) => ({ id, choreName: `Done ${id}`, completedAt: `2026-10-11T${at}:00Z`, with: [] });
const rows = () => [...container.querySelectorAll('[data-slot="row"]')];
const button = (name: RegExp) => [...container.querySelectorAll("button")].find((b) => name.test(b.getAttribute("aria-label") ?? b.textContent ?? ""));

describe("TodaySection other Residents", () => {
  it("is one list with a row per Task, done first, a done one linking to its Resident and an open one opening its Sheet, and the progress at the end of the heading", () => {
    show(dayPlan({ others: [{ residentId: "ana", tasks: [task("t1")], done: [done("d1", "08:40")] }] }));
    expect(container.textContent).toContain("From others");
    expect(container.textContent).toContain("Ana · 1 of 2 done");
    const others = rows().filter((r) => r.textContent?.includes("Ana"));
    expect(others.map((r) => r.textContent)).toEqual([expect.stringContaining("Done d1"), expect.stringContaining("Chore t1")]);
    expect(others[0]!.querySelector('a[href="/home/residents/ana"]')).not.toBeNull();
    expect(others[1]!.querySelector("a")).toBeNull();
    expect(others[1]!.querySelector("button")).not.toBeNull();
  });

  it("sums the progress without a name for two or more Residents", () => {
    show(dayPlan({ others: [
      { residentId: "ana", tasks: [task("t1")], done: [] },
      { residentId: "bia", tasks: [task("t2")], done: [done("d1", "08:40")] },
    ] }));
    expect(container.textContent).toContain("1 of 3 done");
    expect(container.textContent).not.toContain("Ana · 1 of");
  });

  it("shows a two-person Task once, naming both", () => {
    const shared = { ...task("t1"), with: ["bia"] };
    show(dayPlan({ others: [
      { residentId: "ana", tasks: [shared], done: [] },
      { residentId: "bia", tasks: [{ ...shared, with: ["ana"] }], done: [] },
    ] }));
    const named = rows().filter((r) => r.textContent?.includes("Ana and Bia"));
    expect(named).toHaveLength(1);
  });

  it("keeps the open Sheet when its Task leaves the list", () => {
    show(dayPlan({ others: [{ residentId: "ana", tasks: [task("t1")], done: [] }] }));
    act(() => button(/Chore t1/)!.click());
    expect(document.querySelector('[data-slot="sheet"]')).not.toBeNull();
    const before = document.querySelector('[data-slot="sheet"]')?.textContent;
    // Recorded only for you: the Task is no longer anyone else's.
    show(dayPlan({ others: [] }));
    expect(document.querySelector('[data-slot="sheet"]')).not.toBeNull();
    // The same instance, so its "Registrado para …" outcome survives.
    expect(document.querySelector('[data-slot="sheet"]')?.textContent).toBe(before);
  });

  it("has no section when nobody else has anything", () => {
    show(dayPlan({ others: [{ residentId: "ana", tasks: [], done: [] }] }));
    expect(container.textContent).not.toContain("From others");
  });
});

describe("TodaySection own Tasks", () => {
  const mine = [task("a"), task("b")];

  it("puts a short Accept all in the heading row, naming the count for assistive tech", () => {
    show(dayPlan({ mine }));
    const accept = button(/Accept all 2 Tasks/)!;
    expect(accept.textContent).toBe("Accept all");
    expect(accept.closest('[data-slot="section-heading"]')?.textContent).toContain("Your Tasks");
  });

  it("disables every action offline and says why once, on the first card", () => {
    show(dayPlan({ mine, pool: [task("p")] }), { offline: true });
    const actions = [...container.querySelectorAll("button")].filter((b) => /^(Accept|Refuse|Take)/.test(b.getAttribute("aria-label") ?? ""));
    expect(actions.length).toBeGreaterThanOrEqual(5);
    expect(actions.every((b) => b.disabled)).toBe(true);
    expect(container.textContent?.match(/No connection, the actions return/g)).toHaveLength(1);
    expect(button(/Accept all 2 Tasks/)!.hasAttribute("disabled")).toBe(true);
  });

  it("offers no Change time on a sent Completion: correcting is done in the Histórico", () => {
    show(dayPlan({ mine, doneToday: [done("d1", "09:02")] }), { timezone: "America/Sao_Paulo" });
    expect(container.textContent).toContain("Done d1");
    expect(button(/^Change time/)).toBeUndefined();
  });

  it("enables them online, with no note", () => {
    show(dayPlan({ mine, pool: [task("p")] }));
    expect(button(/^Accept Chore a/)!.hasAttribute("disabled")).toBe(false);
    expect(container.textContent).not.toContain("No connection");
  });
});

describe("TodaySection pool", () => {
  it("lists a compact row per Task with Take, and the Nobody took them caption", () => {
    show(dayPlan({ pool: [task("p1"), { ...task("p2"), people: 2 }] }));
    expect(container.textContent).toContain("Nobody took them");
    expect(button(/^Take Chore p1/)).toBeTruthy();
    expect(button(/^Take Chore p2/)).toBeUndefined();
  });

  it("words the caption for the finished day", () => {
    show(dayPlan({ pool: [task("p1")], doneToday: [done("d1", "09:02")] }), { note: "energy" });
    expect(container.textContent).toContain("If you have Energy left");
  });
});

describe("TodaySection when everything of yours is done", () => {
  it("shows the All done state, with no Your Tasks heading, and Done today as compact rows", () => {
    show(dayPlan({ doneToday: [done("d1", "09:02")] }), { note: "energy" });
    expect(container.textContent).toContain("All done for today");
    expect(container.textContent).not.toContain("Your Tasks");
    expect(container.textContent).toContain("Done today");
    expect(rows().some((r) => r.textContent?.includes("Done d1"))).toBe(true);
  });

  it("keeps Nothing for you today for a day with nothing assigned", () => {
    show(dayPlan(), { note: "energy" });
    expect(container.textContent).toContain("Nothing for you today");
    expect(container.textContent).not.toContain("All done for today");
  });
});
