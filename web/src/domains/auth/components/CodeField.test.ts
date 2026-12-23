// @vitest-environment jsdom
import { act, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { mountWithI18n } from "../../../shared/ui/testing";
import { CodeField } from "./CodeField";

const html = (props: { error?: string } = {}) => renderToStaticMarkup(createElement(CodeField, { label: "Código", name: "code", required: true, ...props }));

describe("CodeField", () => {
  it("is one real input, named by one label, with the attributes iOS autofill and paste need", () => {
    const markup = html();
    expect(markup.match(/<input/g)).toHaveLength(1);
    expect(markup.match(/<label/g)).toHaveLength(1);
    const input = /<input[^>]*>/.exec(markup)![0];
    expect(input).toContain('type="text"');
    expect(input).toContain('inputMode="numeric"');
    expect(input).toContain('autoComplete="one-time-code"');
    expect(input).toContain('pattern="[0-9]*"');
    expect(input).toContain('maxLength="6"');
    expect(input).toContain('name="code"');
    expect(input).not.toContain("readOnly");
    expect(input).not.toContain("aria-hidden");
  });

  it("draws six boxes that no tap or screen reader meets", () => {
    const markup = html();
    const boxes = /<div aria-hidden="true" class="[^"]*pointer-events-none[^"]*">(.*?)<\/div>/s.exec(markup)![1]!;
    expect(boxes.match(/<span/g)).toHaveLength(6);
    // Nothing typed yet: the first box is the next empty one.
    expect(boxes.match(/border-entry-accent/g)).toHaveLength(1);
    expect(boxes.indexOf("border-entry-accent")).toBeLessThan(boxes.indexOf("</span>"));
  });

  it("announces its error under the boxes and ties the input to it", () => {
    const markup = html({ error: "Esse código não está certo." });
    expect(markup).toContain('role="alert"');
    expect(markup).toContain("Esse código não está certo.");
    expect(/<input[^>]*>/.exec(markup)![0]).toContain('aria-invalid="true"');
    expect(markup.indexOf('role="alert"')).toBeGreaterThan(markup.indexOf("<input"));
  });

  describe("as the code is typed", () => {
    const { render, container } = mountWithI18n();

    it("moves the accent border to the next empty box", () => {
      render(createElement(CodeField, { label: "Código", name: "code" }));
      const marked = () => [...container().querySelectorAll('[aria-hidden="true"] > span')].map((box) => box.classList.contains("border-entry-accent"));
      expect(marked()).toEqual([true, false, false, false, false, false]);

      const input = container().querySelector("input")!;
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      act(() => {
        setValue.call(input, "48");
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      expect(marked()).toEqual([false, false, true, false, false, false]);
    });
  });
});
