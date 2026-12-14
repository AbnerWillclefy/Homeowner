import { render, screen } from "@testing-library/react";
import { Home } from "lucide-react";
import { expect, it } from "vitest";
import { BottomBar } from "./bottom-bar";

it("pads 8px on top and at the sides and max(24px, 16px + safe area) at the bottom", () => {
  render(<BottomBar label="Nav" items={[{ href: "#a", label: "A", icon: Home }]} />);
  const cls = screen.getByRole("navigation").className;
  expect(cls).toContain("px-2");
  expect(cls).toContain("pt-2");
  expect(cls).toContain("pb-[max(var(--space-24),calc(var(--space-16)+env(safe-area-inset-bottom)))]");
});

it("never truncates a tab label", () => {
  render(<BottomBar label="Nav" items={[{ href: "#a", label: "Lançamentos", icon: Home, current: true }]} />);
  const cls = screen.getByText("Lançamentos").className;
  expect(cls).not.toContain("truncate");
  expect(cls).toContain("whitespace-nowrap");
});
