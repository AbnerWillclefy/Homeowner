import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { Switch } from "./switch";

afterEach(cleanup);

it("is named by its label alone", () => {
  render(<Switch label="Heights" />);
  expect(screen.getByRole("switch", { name: "Heights" })).toBeTruthy();
});

it("a caption describes the switch without changing its name", () => {
  render(<Switch label="Heights" caption="1 Chore needs this" leading={<span data-testid="tile" />} />);
  const field = screen.getByRole("switch", { name: "Heights", description: "1 Chore needs this" });
  expect(field).toBeTruthy();
  expect(screen.getByTestId("tile")).toBeTruthy();
});
