// @vitest-environment jsdom
import { createElement } from "react";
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
});
