// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { I18nProvider } from "../../../shared/i18n";
import type { ResidentDay } from "../api/api";
import { CompletionDays } from "./CompletionDays";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const completion = (id: string, choreName: string, completedAt: string, withNames: string[] = []) => ({
  id,
  choreName,
  category: "kitchen",
  completedAt,
  with: withNames.map((name, index) => ({ id: "p" + index, name })),
});
const DAYS: ResidentDay[] = [
  { date: "2030-01-15", completions: [completion("c1", "Wash the dishes", "2030-01-15T15:00:00Z", ["Bruna"])] },
  { date: "2030-01-14", completions: [completion("c2", "Take out the trash", "2030-01-14T15:00:00Z")] },
];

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

const render = (days: ResidentDay[], timeZone = "America/Sao_Paulo", headingLevel: "h2" | "h3" = "h2") =>
  act(() =>
    root.render(
      createElement(
        I18nProvider,
        null,
        createElement(CompletionDays, { days, today: "2030-01-15", timeZone, empty: "Nothing yet.", headingLevel }),
      ),
    ),
  );

describe("CompletionDays", () => {
  it("shows a heading per day, newest first, in the order given, over one row per Completion", () => {
    render(DAYS);
    expect([...container.querySelectorAll("h2")].map((h) => h.textContent)).toEqual(["Today", "Yesterday"]);
    expect(container.querySelectorAll("ul")).toHaveLength(2);
    expect(container.querySelectorAll("li")).toHaveLength(2);
    expect(container.querySelector("section")).toBeNull();
  });

  it("puts the headings at the level the screen asks for", () => {
    render(DAYS, "America/Sao_Paulo", "h3");
    expect([...container.querySelectorAll("h3")].map((h) => h.textContent)).toEqual(["Today", "Yesterday"]);
    expect(container.querySelector("h2")).toBeNull();
  });

  it("names the Chore, the Category and the time, and who a two-person Completion was done with", () => {
    render(DAYS);
    const items = [...container.querySelectorAll("li")].map((li) => li.textContent);
    expect(items[0]).toContain("Wash the dishes");
    expect(items[0]).toContain("Kitchen · 12:00 PM · with Bruna");
    expect(items[1]).toContain("Take out the trash");
    expect(items[1]).toContain("Kitchen · 12:00 PM");
    expect(items[1]).not.toContain("with");
  });

  it("writes the time in the Home's zone, not the device's", () => {
    render(DAYS, "Asia/Tokyo");
    expect([...container.querySelectorAll("li")][1]!.textContent).toContain("Kitchen · 12:00 AM");
  });

  it("shows only the empty content when there are no Completions", () => {
    render([]);
    expect(container.textContent).toBe("Nothing yet.");
    expect(container.querySelector("h2")).toBeNull();
  });
});
