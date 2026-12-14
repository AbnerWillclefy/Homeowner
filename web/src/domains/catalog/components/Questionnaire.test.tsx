// @vitest-environment jsdom
import { act, createElement, useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { mountWithI18n } from "../../../shared/ui/testing";
import { initialAnswers, type AnswersState } from "../logic/answers";
import { Questionnaire } from "./Questionnaire";

// What Radix's checkbox and switch call; jsdom has none.
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

let latest: AnswersState;
function Harness({ errors = {} }: { errors?: Record<string, string> }) {
  const [value, setValue] = useState(initialAnswers);
  latest = value;
  return createElement(Questionnaire, { idPrefix: "q", value, onChange: setValue, errors, disabled: false });
}

describe("Questionnaire", () => {
  const { render, container } = mountWithI18n();
  afterEach(() => void (latest = initialAnswers()));
  const named = (label: string) => container().querySelector<HTMLElement>(`[aria-label="${label}"]`)!;
  const press = (el: HTMLElement) => act(() => void el.click());

  it("draws one compact Card per group, each a fieldset with its legend", () => {
    render(createElement(Harness));
    const legends = [...container().querySelectorAll("[data-slot=card] > fieldset > legend")].map((l) => l.textContent);
    expect(legends).toEqual(["Rooms", "Outdoor space", "Pets", "Trash collection days", "Recycling collection days", "Habits"]);
  });

  it("lets a room count step down to 0, where the minus is aria-disabled", () => {
    render(createElement(Harness));
    expect(latest.rooms.bedrooms).toBe(1);
    press(named("Less: Bedrooms"));
    expect(latest.rooms.bedrooms).toBe(0);
    expect(named("Less: Bedrooms").getAttribute("aria-disabled")).toBe("true");
  });

  it("stops Kitchens at 3 and the others at 10", () => {
    render(createElement(Harness));
    for (let i = 0; i < 5; i++) press(named("More: Kitchens"));
    for (let i = 0; i < 12; i++) press(named("More: Balconies"));
    expect(latest.rooms.kitchens).toBe(3);
    expect(latest.outdoor.balconies).toBe(10);
    expect(named("More: Kitchens").getAttribute("aria-disabled")).toBe("true");
  });

  it("presses several collection days, in the week's own order, and releases one", () => {
    render(createElement(Harness));
    const group = container().querySelector<HTMLElement>('[data-slot=segmented-control][aria-label="Trash collection days"]')!;
    // The day's full name is its sr-only text, so match the button by that text.
    const day = (name: string) => [...group.querySelectorAll<HTMLElement>("button")].find((b) => b.querySelector(".sr-only")?.textContent === name)!;
    press(day("Friday"));
    press(day("Monday"));
    expect(latest.collection.trash.slice().sort()).toEqual([1, 5]);
    expect(day("Monday").getAttribute("aria-pressed")).toBe("true");
    press(day("Friday"));
    expect(latest.collection.trash).toEqual([1]);
    expect(latest.collection.recycling).toEqual([]);
  });

  it("checks pets, with none being valid", () => {
    render(createElement(Harness));
    expect(latest.pets).toEqual([]);
    press(container().querySelector<HTMLElement>('button[role=checkbox]')!);
    expect(latest.pets).toEqual(["dog"]);
    press(container().querySelector<HTMLElement>('button[role=checkbox]')!);
    expect(latest.pets).toEqual([]);
  });

  it("picks one cooking frequency and flips the appliance switches", () => {
    render(createElement(Harness));
    press([...container().querySelectorAll<HTMLElement>("[role=radio]")].find((r) => r.textContent === "Every day")!);
    expect(latest.habits.cooking).toBe("daily");
    press(container().querySelector<HTMLElement>("[role=switch]")!);
    expect(latest.habits.dishwasher).toBe(true);
  });

  it("shows the API's refusal inside its group, naming the field, and ties it to the fieldset", () => {
    render(createElement(Harness, { errors: { "rooms.kitchens": "out_of_range" } }));
    const error = container().querySelector("#q-rooms\\.kitchens-error")!;
    expect(error.textContent).toBe("Kitchens: Outside the allowed range.");
    expect(error.closest("fieldset")!.getAttribute("aria-describedby")).toBe(error.id);
  });
});
