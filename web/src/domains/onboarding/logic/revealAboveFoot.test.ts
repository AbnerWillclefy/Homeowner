// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { revealAboveFoot } from "./revealAboveFoot";

const at = (element: Element, box: { top?: number; bottom?: number }) => {
  element.getBoundingClientRect = () => box as DOMRect;
};

/** A form whose alerts end at `bottoms`, over a foot that starts at 420. */
function screen(...bottoms: number[]) {
  document.body.innerHTML = `<form>${bottoms.map(() => '<p role="alert">why</p>').join("")}</form><div data-slot="onboarding-foot"></div>`;
  document.querySelectorAll("p").forEach((alert, i) => at(alert, { bottom: bottoms[i] }));
  at(document.querySelector('[data-slot="onboarding-foot"]')!, { top: 420 });
  return document.querySelector("form")!;
}

const scrollBy = vi.spyOn(window, "scrollBy").mockImplementation(() => {});
afterEach(() => {
  scrollBy.mockClear();
  document.body.innerHTML = "";
});

describe("revealAboveFoot", () => {
  it("scrolls the first message above the foot, with a 16px gap", () => {
    revealAboveFoot(screen(476, 900));
    expect(scrollBy).toHaveBeenCalledWith(0, 72);
  });

  it("leaves a message that is already clear where it is", () => {
    revealAboveFoot(screen(404));
    expect(scrollBy).not.toHaveBeenCalled();
  });

  it("does nothing without a message, a foot or a form", () => {
    revealAboveFoot(screen());
    const form = screen(476);
    document.querySelector('[data-slot="onboarding-foot"]')!.remove();
    revealAboveFoot(form);
    revealAboveFoot(null);
    expect(scrollBy).not.toHaveBeenCalled();
  });
});
