import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ShareBar } from "./share-bar";

const segments = (el: HTMLElement) => Array.from(el.querySelectorAll<HTMLElement>("[data-slot=segment]"));

describe("ShareBar", () => {
  it("draws one segment per share, as wide as its share", () => {
    render(<ShareBar label="Moradia 68%, Mercado 12%" segments={[{ category: "housing", share: 0.68 }, { category: "groceries", share: 0.12 }]} />);
    const s = segments(screen.getByRole("img"));
    expect(s.map((x) => x.style.width)).toEqual(["68%", "12%"]);
    expect(s[0]!.className).toContain("bg-cat-housing");
    expect(s[1]!.className).toContain("bg-cat-groceries");
  });

  it("names itself with the label", () => {
    render(<ShareBar label="Moradia 100%" segments={[{ category: "housing", share: 1 }]} />);
    expect(screen.getByRole("img", { name: "Moradia 100%" })).toBeTruthy();
  });

  it("keeps a 2px minimum for a share under 1%", () => {
    render(<ShareBar label="x" segments={[{ category: "housing", share: 0.995 }, { category: "pets", share: 0.005 }]} />);
    const [big, tiny] = segments(screen.getByRole("img"));
    expect(tiny!.className).toContain("min-w-0.5");
    expect(big!.className).toContain("min-w-0.5");
  });

  it("renders an empty track for no segments", () => {
    render(<ShareBar label="Sem gastos" segments={[]} />);
    const track = screen.getByRole("img", { name: "Sem gastos" });
    expect(segments(track)).toHaveLength(0);
  });
});
