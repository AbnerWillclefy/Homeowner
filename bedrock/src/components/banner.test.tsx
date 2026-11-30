import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { Banner } from "./banner";

afterEach(cleanup);

it("danger is an assertive alert, the other tones are polite statuses", () => {
  render(<Banner tone="danger">Broken</Banner>);
  expect(screen.getByRole("alert").textContent).toBe("Broken");
  cleanup();
  for (const tone of ["neutral", "warning", "positive"] as const) {
    render(<Banner tone={tone}>Fine</Banner>);
    expect(screen.getByRole("status").textContent).toBe("Fine");
    cleanup();
  }
});

it("positive has a green check icon on a neutral surface", () => {
  render(<Banner tone="positive">You joined.</Banner>);
  const banner = screen.getByRole("status");
  expect(banner.className).toContain("bg-surface-hover");
  expect(banner.querySelector("svg")!.getAttribute("class")).toContain("text-positive");
});
