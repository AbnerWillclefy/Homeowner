import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { I18nContext } from "../../../shared/i18n/context";
import { PasswordField } from "./PasswordField";

describe("PasswordField", () => {
  it("shows the password with a bare 40px icon, not one on a filled circle", () => {
    const i18n = { locale: "en-US" as const, setLocale() {}, t: (key: string) => key };
    const markup = renderToStaticMarkup(createElement(I18nContext.Provider, { value: i18n }, createElement(PasswordField, { label: "Password" })));
    const classes = /<button[^>]*class="([^"]*)"/.exec(markup)![1]!.split(" ");
    expect(classes).toContain("bg-transparent");
    expect(classes).not.toContain("bg-surface-hover");
    expect(classes).toContain("rounded-md");
    expect(classes).not.toContain("rounded-full");
    expect(classes).toContain("size-10!");
  });
});
