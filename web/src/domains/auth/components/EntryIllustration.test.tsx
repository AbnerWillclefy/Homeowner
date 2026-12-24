// @vitest-environment jsdom
import { createElement } from "react";
import { Mail } from "lucide-react";
import { describe, expect, it } from "vitest";
import { mountWithI18n } from "../../../shared/ui/testing";
import { EntryIllustration } from "./EntryIllustration";

describe("EntryIllustration", () => {
  const { render, container } = mountWithI18n();

  it("rings its back button in the hero's text colour: the focus colour is 1:1 on the light hero", () => {
    render(createElement(EntryIllustration, { back: { label: "Back", onClick: () => {} } }));
    const classes = container().querySelector('button[aria-label="Back"]')!.className;
    expect(classes).toContain("focus-visible:outline-2");
    expect(classes).toContain("focus-visible:outline-on-hero");
  });

  it("adds the check badge and the confetti on the done step only, both decoration and the confetti moving only when motion is allowed", () => {
    render(createElement(EntryIllustration, { done: true }));
    const badge = container().querySelector('[data-testid="hero-badge"]')!;
    expect(badge.getAttribute("aria-hidden")).toBe("true");
    expect(badge.querySelector(".lucide-circle-check")).not.toBeNull();
    expect(badge.classList).toContain("bg-brand");
    // A bare duration would cross-fade the badge's colours between steps under reduced motion too.
    expect([...badge.classList].filter((c) => c.startsWith("duration-"))).toEqual([]);

    const confetti = container().querySelector('[data-testid="confetti"]')!;
    expect(confetti.getAttribute("aria-hidden")).toBe("true");
    const pieces = [...confetti.querySelectorAll("g")];
    expect(pieces).toHaveLength(8);
    for (const piece of pieces) {
      const animation = [...piece.classList].filter((c) => /animate-in|fade-in|slide-in|fill-mode|duration|ease/.test(c));
      expect(animation.length).toBeGreaterThan(0);
      expect(animation.every((c) => c.startsWith("motion-safe:"))).toBe(true);
    }

    for (const props of [{}, { badge: Mail }]) {
      render(createElement(EntryIllustration, props));
      expect(container().querySelector('[data-testid="confetti"]')).toBeNull();
      expect(container().querySelector(".lucide-circle-check")).toBeNull();
    }
  });
});
