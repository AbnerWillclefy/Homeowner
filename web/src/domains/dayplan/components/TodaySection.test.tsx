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
import { UndoContext, type Undo } from "../../../shared/undo/undoContext";
import type { DayPlan } from "../api/api";
import { dayPlan, task } from "../testing/fixtures";
import { TodaySection } from "./TodaySection";

// The stand-in page titles `show` adds; afterEach removes them.
const titles: HTMLElement[] = [];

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
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  for (const title of titles.splice(0)) title.remove();
  vi.useRealTimers();
});

type Shell = NonNullable<ComponentProps<typeof ShellContext.Provider>["value"]>;

const RESIDENTS = [
  { id: "ana", you: false, name: "Ana", initials: "AN", avatarTone: "kitchen", photoUrl: null },
  { id: "bia", you: false, name: "Bia", initials: "BI", avatarTone: "pets", photoUrl: null },
];

function show(plan: DayPlan, { offline = false, timezone, state }: { offline?: boolean; timezone?: string; state?: unknown } = {}) {
  const shell = {
    home: { state: timezone ? { kind: "ready", home: { timezone } } : { kind: "loading" } },
    residents: { byResidentId: (id: string) => RESIDENTS.find((r) => r.id === id) },
  } as unknown as Shell;
  const i18n: I18n = { locale: "en-US", setLocale: () => {}, t: (key, params) => translate("en-US", key, params) };
  const reload = vi.fn();
  const day = {
    state: state ?? { kind: "ready", plan },
    refreshing: false,
    acting: null,
    changed: 0,
    reload,
    run: vi.fn(),
  } as never;
  const undo = vi.fn();
  // Holds the Completion of `d1`, so its card has Desfazer.
  const heldWrite = { id: 1, key: "done:d1", scope: "dayplan", apply: (data: unknown) => data };
  const title = document.createElement("h1");
  title.tabIndex = -1;
  container.before(title);
  titles.push(title);
  const render = (held: typeof heldWrite | null) =>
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
              createElement(
                UndoContext.Provider,
                { value: { pending: [], held, undo } as unknown as Undo },
                createElement(TodaySection, { day, offline, headingId: "h", headingRef: { current: title } }),
              ),
            ),
          ),
        ),
      ),
    ),
  );
  render(heldWrite);
  return { reload, undo, title, release: () => render(null) };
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

  it("gives each proposed Task Refuse then Done, named after it, and no Accept and no Accept all", () => {
    show(dayPlan({ mine }));
    const names = [...container.querySelectorAll("article button")].map((b) => b.getAttribute("aria-label")).filter((n) => /^(Refuse|Done|Accept)/.test(n ?? ""));
    expect(names).toEqual(["Refuse Chore a", "Done with Chore a", "Refuse Chore b", "Done with Chore b"]);
    expect(container.querySelector('[data-slot="section-heading"]')?.textContent).toContain("Your Tasks");
    expect(container.textContent).not.toMatch(/Accept|Committed|Taken on/);
  });

  it("disables every action offline and says why once, on the first card", () => {
    show(dayPlan({ mine, pool: [task("p")] }), { offline: true });
    const actions = [...container.querySelectorAll("button")].filter((b) => /^(Done|Refuse|Take)/.test(b.getAttribute("aria-label") ?? ""));
    expect(actions.length).toBeGreaterThanOrEqual(5);
    expect(actions.every((b) => b.disabled)).toBe(true);
    expect(container.textContent?.match(/No connection, the actions return/g)).toHaveLength(1);
  });

  it("offers no Change time on a sent Completion: correcting is done in the Histórico", () => {
    show(dayPlan({ mine, doneToday: [done("d1", "09:02")] }), { timezone: "America/Sao_Paulo" });
    expect(container.textContent).toContain("Done d1");
    expect(button(/^Change time/)).toBeUndefined();
  });

  it("enables them online, with no note", () => {
    show(dayPlan({ mine, pool: [task("p")] }));
    expect(button(/^Done with Chore a/)!.hasAttribute("disabled")).toBe(false);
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
    show(dayPlan({ pool: [task("p1")], doneToday: [done("d1", "09:02")] }));
    expect(container.textContent).toContain("If you have Energy left");
  });
});

describe("TodaySection when everything of yours is done", () => {
  it("shows the All done state, with no Your Tasks heading, and Done today as compact rows", () => {
    show(dayPlan({ doneToday: [done("d1", "09:02")] }));
    expect(container.textContent).toContain("All done for today");
    expect(container.textContent).not.toContain("Your Tasks");
    expect(container.textContent).toContain("Done today");
    expect(rows().some((r) => r.textContent?.includes("Done d1"))).toBe(true);
  });

  it.each([
    ["task", "What you refused went back for whoever can. Resting counts too."],
    ["rescue", "The Task went back for whoever can. Resting counts too."],
  ] as const)("shows the Free day state after a refused %s", (refused, text) => {
    show(dayPlan({ refused }));
    expect(container.textContent).toContain("Free day");
    expect(container.textContent).toContain(text);
    expect(container.textContent).not.toContain("Nothing for you today");
  });

  it("keeps Nothing for you today for a day with nothing assigned", () => {
    show(dayPlan());
    expect(container.textContent).toContain("Nothing for you today");
    expect(container.textContent).not.toContain("All done for today");
  });
});

describe("TodaySection days with no Tasks of yours", () => {
  it("says a rest day (Energy 0) is a rest day, and still lists the pool", () => {
    show(dayPlan({ energy: 0, pool: [task("p1")] }));
    expect(container.textContent).toContain("Today is a rest day");
    expect(container.textContent).not.toContain("Your Tasks");
    expect(container.textContent).not.toContain("Nothing for you today");
    expect(button(/^Take Chore p1/)).toBeTruthy();
  });

  it("says nothing was proposed on a day with Energy, without sending the Resident anywhere", () => {
    show(dayPlan({ energy: 3 }));
    expect(container.textContent).toContain("Nothing for you today");
    expect(container.textContent).not.toContain("Today is a rest day");
    expect(container.querySelector("a")).toBeNull();
  });

  it("says the plan was made without a Resident the run did not plan, with Pegar in the pool", () => {
    show(dayPlan({ energy: null, pool: [task("p1")] }));
    expect(container.textContent).toContain("Today's plan was made without you");
    expect(container.textContent).toContain("You are in the next one. To start today, take something from Still to do.");
    expect(container.textContent).not.toMatch(/rest day|Nothing for you today/);
    expect(button(/^Take Chore p1/)).toBeTruthy();
  });

  it("says the plan is not out yet and when it comes, with no pool and no others", () => {
    vi.setSystemTime("2030-01-15T10:29:00Z"); // 07:29 in the Home
    show(dayPlan({ planned: false, energy: null, allocationTime: "07:30", pool: [task("p1")] }), { timezone: "America/Fortaleza" });
    expect(container.textContent).toContain("Today's plan is not out yet");
    expect(container.textContent).toContain("It comes out at 7:30 AM");
    expect(container.textContent).not.toContain("Still to do");
    expect(button(/^Take/)).toBeUndefined();
  });

  it("says the plan is on its way, with no clock time, once the plan time has passed", () => {
    vi.setSystemTime("2030-01-15T10:30:00Z"); // 07:30 in the Home
    show(dayPlan({ planned: false, energy: null, allocationTime: "07:30", pool: [task("p1")] }), { timezone: "America/Fortaleza" });
    expect(container.textContent).toContain("Today's plan is on the way");
    expect(container.textContent).toContain("It comes out in a few minutes, and the Tasks show up here.");
    expect(container.textContent).not.toContain("7:30");
    expect(container.textContent).not.toContain("Still to do");
  });

  it("leaves a refused plan to its own sentence, with no empty-day state", () => {
    show(dayPlan({ planned: false, rejected: true, energy: null }));
    expect(container.textContent).toContain("could not be used");
    expect(container.textContent).not.toContain("Nothing for you today");
  });
});

describe("TodaySection rescue day", () => {
  const rescue = { ...task("r"), reason: "rescue_day", windowEnd: "2026-09-29", currentEffort: 4, baseEffort: 4 };

  it("shows the one Task with its short reason, a late badge with the days, and only Refuse and Done", () => {
    show(dayPlan({ mine: [rescue], energy: 1 }));
    const card = container.querySelector("article")!;
    expect(card.textContent).toContain("Today it comes alone. You decide.");
    expect(card.textContent).toContain("12 days overdue");
    expect(card.querySelector("svg.lucide-clock")).not.toBeNull();
    expect([...card.querySelectorAll("button")].map((b) => b.getAttribute("aria-label")).filter((n) => /^(Refuse|Done)/.test(n ?? ""))).toEqual(["Refuse Chore r", "Done with Chore r"]);
  });

  it("gives an ordinary Task no late badge", () => {
    show(dayPlan({ mine: [{ ...task("a"), windowEnd: "2026-09-29" }] }));
    expect(container.querySelector("article")?.textContent).not.toContain("overdue");
  });

  it("tells the pool Task that waits for its rescue day only that, with no date and no Take", () => {
    show(dayPlan({ pool: [{ ...task("w"), reason: "awaiting_rescue", windowEnd: "2026-09-26" }, task("p1")] }));
    const row = rows().find((r) => r.textContent?.includes("Chore w"))!;
    expect(row.textContent).toContain("Waits for a better day");
    expect(row.textContent).toContain("15 days overdue");
    expect(row.textContent).not.toMatch(/Sep|Oct|\d{4}/);
    // Told by its lateness alone, as the artboard draws it: the Effort is left out, a plain row keeps it.
    const effort = /Very light|Light|Medium|Heavy|Very heavy/;
    expect(row.textContent).not.toMatch(effort);
    expect(rows().find((r) => r.textContent?.includes("Chore p1"))!.textContent).toMatch(effort);
    expect(button(/^Take Chore w/)).toBeUndefined();
    expect(button(/^Take Chore p1/)).toBeTruthy();
  });
});

describe("TodaySection when the Day Plan cannot be read", () => {
  it("shows its own alert with Retry and nothing of a plan, and Retry reads again", () => {
    const { reload } = show(dayPlan(), { state: { kind: "failed", reason: "error" } });
    expect(container.querySelector('p[role="alert"]')?.textContent).toBe(translate("en-US", "dayplan.load.error"));
    expect(container.textContent).not.toContain("Nothing for you today");
    act(() => button(/Try again/)!.click());
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

describe("TodaySection focus, when the pressed button goes away", () => {
  it("moves to the page's title on the card's Desfazer", () => {
    const { undo, title } = show(dayPlan({ mine: [task("a")], doneToday: [done("d1", "09:02")] }));
    const desfazer = button(/^Undo finishing Done d1/)!;
    desfazer.focus();
    act(() => desfazer.click());
    expect(undo).toHaveBeenCalledWith(1);
    expect(document.activeElement).toBe(title);
  });

  it("moves to the page's title when the Toast's timer drops the held write under the focused Desfazer", () => {
    const { title, release } = show(dayPlan({ mine: [task("a")], doneToday: [done("d1", "09:02")] }));
    button(/^Undo finishing Done d1/)!.focus();
    release();
    expect(button(/^Undo finishing Done d1/)).toBeUndefined();
    expect(document.activeElement).toBe(title);
  });

  it("leaves the focus alone when the held write goes and the Desfazer was not focused", () => {
    const { title, release } = show(dayPlan({ mine: [task("a")], doneToday: [done("d1", "09:02")] }));
    release();
    expect(document.activeElement).not.toBe(title);
  });

  it("moves to the page's title on Retry, whose button the loading state takes away", () => {
    const { reload, title } = show(dayPlan(), { state: { kind: "failed", reason: "error" } });
    const retry = button(/^Try again/)!;
    retry.focus();
    act(() => retry.click());
    expect(reload).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(title);
  });
});
