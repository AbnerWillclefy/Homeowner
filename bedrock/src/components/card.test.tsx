import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Card, CardLabel } from "./card";

afterEach(cleanup);

it("puts the arrow cue and the content inside the consumer's link", () => {
  render(
    <Card asChild>
      <a href="#x">
        <CardLabel>Gastos</CardLabel>
      </a>
    </Card>,
  );
  const link = screen.getByRole("link", { name: "Gastos" });
  expect(link.querySelector("svg[aria-hidden]")).not.toBeNull();
});

it("draws a dismiss button named by dismissLabel, 48px, that calls onDismiss", () => {
  const onDismiss = vi.fn();
  render(
    <Card onDismiss={onDismiss} dismissLabel="Dispensar o resumo">
      <CardLabel>Resumo</CardLabel>
    </Card>,
  );
  const button = screen.getByRole("button", { name: "Dispensar o resumo" });
  expect(button.className).toContain("size-12");
  fireEvent.click(button);
  expect(onDismiss).toHaveBeenCalledOnce();
});

it("disables the dismiss button when dismissDisabled", () => {
  render(<Card onDismiss={() => {}} dismissLabel="Dispensar" dismissDisabled />);
  expect((screen.getByRole("button", { name: "Dispensar" }) as HTMLButtonElement).disabled).toBe(true);
});

it("swaps the button for a status while dismissing", () => {
  render(<Card onDismiss={() => {}} dismissLabel="Dispensar" dismissingLabel="Dispensando" />);
  expect(screen.queryByRole("button")).toBeNull();
  expect(screen.getByRole("status", { name: "Dispensando" })).not.toBeNull();
});

it("draws no dismiss control without onDismiss", () => {
  render(<Card dismissLabel="Dispensar" />);
  expect(screen.queryByRole("button")).toBeNull();
});
