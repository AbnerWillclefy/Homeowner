import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BankLogo } from "./BankLogo";

const logo = (name: string) => render(<BankLogo name={name} />).container.firstElementChild as HTMLElement;
const colours = (el: HTMLElement) => [getComputedStyle(el).backgroundColor, getComputedStyle(el).color];

describe("BankLogo", () => {
  it.each([
    ["Nubank", "Nu", "rgb(130, 10, 209)", "rgb(255, 255, 255)"],
    ["Itaú", "Itaú", "rgb(236, 112, 0)", "rgb(255, 255, 255)"],
    ["Inter", "In", "rgb(236, 112, 0)", "rgb(255, 255, 255)"],
    ["XP", "XP", "rgb(244, 246, 245)", "rgb(18, 23, 21)"],
    ["Santander", "Sa", "rgb(28, 63, 148)", "rgb(255, 255, 255)"],
    ["Tesouro Direto", "TD", "rgb(28, 63, 148)", "rgb(255, 255, 255)"],
    ["Itaú Unibanco", "Itaú", "rgb(236, 112, 0)", "rgb(255, 255, 255)"],
    ["Nubank Ultravioleta", "Nu", "rgb(130, 10, 209)", "rgb(255, 255, 255)"],
    ["CDB Nubank Reserva", "Nu", "rgb(130, 10, 209)", "rgb(255, 255, 255)"],
    ["Fundo XP Trend", "XP", "rgb(244, 246, 245)", "rgb(18, 23, 21)"],
    ["Banco Inter", "In", "rgb(236, 112, 0)", "rgb(255, 255, 255)"],
    ["itau", "Itaú", "rgb(236, 112, 0)", "rgb(255, 255, 255)"],
    ["  XP Investimentos ", "XP", "rgb(244, 246, 245)", "rgb(18, 23, 21)"],
  ])("draws %s as %s on its brand colour", (name, mark, bg, fg) => {
    const el = logo(name);
    expect(el.textContent).toBe(mark);
    expect(colours(el)).toEqual([bg, fg]);
  });

  it("draws an unknown bank as its initial on the neutral tile", () => {
    const el = logo("Banco Azul");
    expect(el.textContent).toBe("B");
    expect(el.className).toContain("bg-surface-sunken");
    expect(el.className).toContain("text-text-muted");
    expect(el.getAttribute("style")).toBeNull();
  });

  it.each(["", "  "])("draws %j as a question mark, never empty", (name) => {
    expect(logo(name).textContent).toBe("?");
  });

  it("is hidden from assistive technology", () => {
    expect(logo("Nubank").getAttribute("aria-hidden")).toBe("true");
  });
});
