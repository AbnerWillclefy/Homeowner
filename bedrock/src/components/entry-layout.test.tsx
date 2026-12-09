import { render, screen } from "@testing-library/react";
import axe from "axe-core";
import { expect, it } from "vitest";
import { EntryLayout } from "./entry-layout";

const ui = (stepKey: string, title = "Entrar", celebrate = false) => (
  <EntryLayout illustration={<svg aria-hidden data-testid="art" />} title={title} subtitle="Bem-vindo" footer={<a href="/x">Criar conta</a>} stepKey={stepKey} celebrate={celebrate}>
    <button>Enviar</button>
  </EntryLayout>
);

it("renders the illustration, one h1, the subtitle, the form and the footer", () => {
  render(ui("a"));
  expect(screen.getByTestId("art")).toBeTruthy();
  expect(screen.getAllByRole("heading")).toHaveLength(1);
  expect(screen.getByRole("heading", { name: "Entrar" })).toBeTruthy();
  for (const t of ["Bem-vindo", "Enviar", "Criar conta"]) expect(screen.getByText(t)).toBeTruthy();
  expect(document.querySelector('[data-slot="entry-layout"]')).not.toBeNull();
});

it("has no axe violations", async () => {
  const { container } = render(ui("a"));
  expect((await axe.run(container, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
});

it("focuses the h1 on mount, on a new stepKey, and not on the same one", () => {
  const { rerender } = render(ui("a"));
  expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Entrar" }));
  screen.getByRole("button", { name: "Enviar" }).focus();
  rerender(ui("a", "Entrar"));
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Enviar" }));
  rerender(ui("b", "Criar conta"));
  expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Criar conta" }));
});

it("animates only behind motion-safe", () => {
  render(ui("a", "Entrar", true));
  const panel = screen.getByRole("heading").closest("[class*=animate-in]")!;
  const badge = document.querySelector("[class*=zoom-in]")!;
  for (const el of [panel, badge]) {
    const animation = [...el.classList].filter((c) => /animate-in|fade-in|slide-in|zoom-in/.test(c));
    expect(animation.length).toBeGreaterThan(0);
    expect(animation.every((c) => c.startsWith("motion-safe:"))).toBe(true);
  }
});

it("shows the finished-step badge only when celebrating", () => {
  const { rerender } = render(ui("a"));
  expect(document.querySelector("[class*=zoom-in]")).toBeNull();
  rerender(ui("a", "Entrar", true));
  expect(document.querySelector("[class*=zoom-in]")).not.toBeNull();
});

it("draws the overline above the h1 only when given", () => {
  const { rerender } = render(ui("a"));
  expect(screen.queryByText("Passo 1 de 2")).toBeNull();
  rerender(
    <EntryLayout illustration={null} title="Entrar" overline="Passo 1 de 2">
      <button>Enviar</button>
    </EntryLayout>,
  );
  const overline = screen.getByText("Passo 1 de 2");
  expect(overline.compareDocumentPosition(screen.getByRole("heading")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it("sizes the phone hero by `hero`, medium by default", () => {
  const hero = () => document.querySelector('[data-slot="entry-layout"] > div')!.classList;
  const { rerender } = render(ui("a"));
  expect(hero().contains("h-80")).toBe(true);
  for (const [size, cls] of [["tall", "h-92"], ["short", "h-48"]] as const) {
    rerender(
      <EntryLayout illustration={null} title="Entrar" hero={size}>
        <button>Enviar</button>
      </EntryLayout>,
    );
    expect(hero().contains(cls)).toBe(true);
  }
});
