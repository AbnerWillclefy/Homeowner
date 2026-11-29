import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Plus, SearchX } from "lucide-react";
import { afterEach, expect, it, vi } from "vitest";
import { EmptyState } from "./empty-state";

afterEach(cleanup);

it("draws both actions large and full width when given a secondaryAction, and runs each", () => {
  const first = vi.fn();
  const second = vi.fn();
  render(<EmptyState icon={SearchX} title="T" message="M" action={{ label: "Primary", onClick: first }} secondaryAction={{ label: "Secondary", onClick: second, icon: Plus }} />);
  const secondary = screen.getByRole("button", { name: "Secondary" });
  expect(screen.getByRole("button", { name: "Primary" }).className).toContain("w-full");
  expect(secondary.className).toContain("w-full");
  expect(secondary.querySelector("svg")).not.toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Primary" }));
  fireEvent.click(secondary);
  expect(first).toHaveBeenCalledOnce();
  expect(second).toHaveBeenCalledOnce();
});

it("keeps a lone action at its natural width", () => {
  render(<EmptyState icon={SearchX} title="T" message="M" action={{ label: "Only", onClick: () => {} }} />);
  expect(screen.getByRole("button", { name: "Only" }).className).not.toContain("w-full");
});

it("compact pads the state 16px by 24px, and the default 24px by 48px", () => {
  const { container, rerender } = render(<EmptyState icon={SearchX} title="T" message="M" />);
  expect(container.firstElementChild?.className).toContain("px-6 py-12");
  rerender(<EmptyState compact icon={SearchX} title="T" message="M" />);
  expect(container.firstElementChild?.className).toContain("px-4 py-6");
  expect(container.firstElementChild?.className).not.toContain("py-12");
});
