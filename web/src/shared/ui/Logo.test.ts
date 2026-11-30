import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Logo } from "./Logo";

const html = () => renderToStaticMarkup(createElement(Logo));

describe("Logo", () => {
  it("is no heading, so the screen's own question can be the h1, and its text is the wordmark", () => {
    expect(html()).toMatch(/^<span[ >]/);
    expect(html()).not.toMatch(/<h[1-6]/);
    expect(html().replace(/<svg.*?<\/svg>/s, "").replace(/<[^>]+>/g, "")).toBe("homeowner");
  });

  it("names itself by its text alone, so no aria-label can differ from it", () => {
    expect(html()).not.toContain("aria-label");
  });

  it("hides the drawing from assistive technology", () => {
    expect(html()).toMatch(/<svg[^>]*aria-hidden="true"/);
  });

  it("draws the house in the text colour and the check in the brand token", () => {
    const svg = /<svg.*<\/svg>/s.exec(html())![0];
    expect(svg).toContain("currentColor");
    expect(svg).toContain("text-brand");
  });

  it("falls back to the system text colour in forced-colors mode, so it never vanishes", () => {
    expect(html()).toContain("forced-colors:text-[CanvasText]");
  });

  it("is drawn at 24px with the wordmark at 18/24, as the design's brand mark", () => {
    expect(html()).toMatch(/<svg[^>]*width="24"[^>]*height="24"/);
    expect(html()).toContain("text-lg");
    expect(html()).toContain("leading-6");
  });

  it("sets the wordmark in the bold weight (Inter 700, the heaviest Bedrock loads)", () => {
    expect(html()).toContain("font-bold");
  });
});
