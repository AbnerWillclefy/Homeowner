import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Plus } from "lucide-react";
import { createRef } from "react";
import { expect, it, vi } from "vitest";
import { PageHeader } from "./page-header";

it("renders exactly one h1 with the given id, and the ref points at it", () => {
  const ref = createRef<HTMLHeadingElement>();
  render(<PageHeader title="Contas" subtitle="3 contas" id="top" headingRef={ref} />);
  const h1 = screen.getAllByRole("heading");
  expect(h1).toHaveLength(1);
  expect(h1[0].id).toBe("top");
  expect(ref.current).toBe(h1[0]);
  expect(h1[0].tabIndex).toBe(-1);
  expect(screen.getByText("3 contas")).toBeTruthy();
});

it("shows the period, tools, action and trailing slots, and the action is named by its label", async () => {
  const onClick = vi.fn();
  render(<PageHeader title="Contas" period={<p>Novembro</p>} tools={<button>Filtro</button>} trailing={<button>Olho</button>} action={{ label: "Nova conta", icon: Plus, onClick }} />);
  for (const t of ["Novembro", "Filtro", "Olho"]) expect(screen.getByText(t)).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "Nova conta" }));
  expect(onClick).toHaveBeenCalledOnce();
});

it("cuts the subtitle at one line on a phone, unless wrapSubtitle", () => {
  const { rerender } = render(<PageHeader title="T" subtitle={<>Sent to <strong>a@b.test</strong>.</>} />);
  expect(screen.getByText(/Sent to/).className).toContain("truncate");
  rerender(<PageHeader title="T" subtitle="Long sentence" wrapSubtitle />);
  expect(screen.getByText("Long sentence").className).not.toContain("truncate");
});

it("puts `back` before the title, and adds nothing without it", () => {
  const { rerender } = render(<PageHeader title="Tela" back={<a href="/x">Voltar</a>} />);
  const back = screen.getByRole("link", { name: "Voltar" });
  expect(back.compareDocumentPosition(screen.getByRole("heading", { level: 1 })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  rerender(<PageHeader title="Tela" />);
  expect(screen.queryByRole("link")).toBeNull();
});

it("with `brand` the brand is drawn and the one h1 is visually hidden, not removed", () => {
  const ref = createRef<HTMLHeadingElement>();
  const { rerender } = render(<PageHeader title="Hoje" id="top" headingRef={ref} brand={<span>marca</span>} />);
  expect(screen.getByText("marca")).toBeTruthy();
  const h1 = screen.getAllByRole("heading");
  expect(h1).toHaveLength(1);
  expect(h1[0].id).toBe("top");
  expect(ref.current).toBe(h1[0]);
  expect(h1[0].className).toContain("sr-only");
  expect(h1[0].getAttribute("aria-hidden")).toBeNull();
  rerender(<PageHeader title="Hoje" />);
  expect(screen.getByRole("heading").className).not.toContain("sr-only");
});
