import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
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
    expect(boxes.match(/border-focus/g)).toHaveLength(1);
    expect(boxes.indexOf("border-focus")).toBeLessThan(boxes.indexOf("</span>"));
  });

  it("announces its error under the boxes and ties the input to it", () => {
    const markup = html({ error: "Esse código não está certo." });
    expect(markup).toContain('role="alert"');
    expect(markup).toContain("Esse código não está certo.");
    expect(/<input[^>]*>/.exec(markup)![0]).toContain('aria-invalid="true"');
    expect(markup.indexOf('role="alert"')).toBeGreaterThan(markup.indexOf("<input"));
  });
});
