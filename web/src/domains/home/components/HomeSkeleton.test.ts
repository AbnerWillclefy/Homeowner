import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TodaySkeleton } from "./HomeSkeleton";

const render = () => renderToStaticMarkup(createElement(TodaySkeleton));

describe("TodaySkeleton", () => {
  it("holds no block for a Replan control", () => {
    expect(render()).not.toContain('data-skeleton="replan"');
  });

  it("is the header, a heading bar and two Task cards (two buttons, then one), with no summary line", () => {
    const markup = render();
    expect(markup).not.toContain('data-skeleton="summary"');
    expect(markup.match(/data-skeleton="task"/g)).toHaveLength(2);
    expect(markup.match(/h-12 flex-1/g)).toHaveLength(3);
    expect(markup.match(/h-6 w-34/g)).toHaveLength(1);
  });

  it("counts two Bedrock cards, as TodayLoading draws, and the hero placeholder is no card", () => {
    const markup = render();
    expect(markup.match(/data-slot="card"/g)).toHaveLength(2);
    const hero = markup.slice(markup.indexOf('data-testid="hero-skeleton"'), markup.indexOf('data-testid="day-plan-skeleton"'));
    expect(hero).toContain("hero-skeleton");
    expect(hero).not.toContain('data-slot="card"');
  });

  it("reserves the hero card's box between the header and the Task cards, so they do not jump", () => {
    const markup = render();
    expect(markup.match(/data-testid="hero-skeleton"/g)).toHaveLength(1);
    expect(markup.indexOf('data-testid="hero-skeleton"')).toBeLessThan(markup.indexOf('data-skeleton="task"'));
  });

  it("draws the page header once, with the logo and no line under it", () => {
    const markup = render();
    expect(markup.match(/homeowner/g)).toHaveLength(1);
    expect(markup).not.toMatch(/h-8 w-1\/2/);
    expect(markup.match(/h-10 w-16/g)).toHaveLength(1); // the tier chip's placeholder, next to the mic's size-10
    expect(markup.match(/h-5 w-1\/3/g)).toBeNull();
    expect(markup).toContain('data-testid="day-plan-skeleton"');
  });

  it("reserves space with rem-based parts, never fixed pixel heights", () => {
    // The logo's 340px breakpoint is a width query, not a height.
    expect(render().replaceAll("max-[340px]", "")).not.toMatch(/\d\s*px/);
  });

  it("is hidden from screen readers", () => {
    expect(render()).toMatch(/^<div[^>]*aria-hidden="true"/);
  });
});
