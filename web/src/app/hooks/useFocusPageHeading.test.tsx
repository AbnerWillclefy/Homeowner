// @vitest-environment jsdom
import { createElement } from "react";
import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { mountWithI18n } from "../../shared/ui/testing";
import { useFocusPageHeading } from "./useFocusPageHeading";

function Screen({ when, title }: { when: boolean; title: string }) {
  useFocusPageHeading(when);
  return createElement("h1", null, title);
}

describe("useFocusPageHeading", () => {
  const { render, container } = mountWithI18n();
  const heading = () => container().querySelector("h1");

  it("leaves focus alone until asked, then puts it on the h1 a task later", () => {
    render(createElement(Screen, { when: false, title: "Old" }));
    act(() => vi.runAllTimers());
    expect(document.activeElement).toBe(document.body);

    render(createElement(Screen, { when: true, title: "New" }));
    expect(document.activeElement).toBe(document.body);
    act(() => vi.runAllTimers());
    expect(document.activeElement).toBe(heading());
  });
});
