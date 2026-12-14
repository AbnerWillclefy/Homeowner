import { render, screen } from "@testing-library/react";
import { Lock } from "lucide-react";
import { expect, it } from "vitest";
import { Input } from "./input";

it("has a programmatic label", () => {
  render(<Input label="Name" />);
  expect(screen.getByRole("textbox", { name: "Name" })).toBeTruthy();
});

it("describes the field by the hint when there is no error", () => {
  render(<Input label="Name" hint="As on your ID" />);
  const field = screen.getByRole("textbox", { description: "As on your ID" });
  expect(field.getAttribute("aria-invalid")).toBeNull();
  expect(screen.queryByRole("alert")).toBeNull();
});

it("the error replaces the hint, is announced and tied to the field", () => {
  render(<Input label="Name" hint="As on your ID" error="Enter your name." />);
  const field = screen.getByRole("textbox", { description: "Enter your name." });
  expect(field.getAttribute("aria-invalid")).toBe("true");
  expect(screen.getByRole("alert").textContent).toBe("Enter your name.");
  expect(screen.queryByText("As on your ID")).toBeNull();
});

it("hideLabel keeps the label for screen readers only", () => {
  render(<Input label="Question" hideLabel />);
  expect(screen.getByText("Question").className).toContain("sr-only");
  expect(screen.getByRole("textbox", { name: "Question" })).toBeTruthy();
});

it("is drawn at control-lg on a phone, and control-md above it", () => {
  render(<Input label="Name" />);
  const cls = screen.getByRole("textbox").className;
  expect(cls).toContain("max-tablet:h-control-lg");
  expect(cls).toContain("h-control-md");
});

it("labelEnd sits in the label's row, outside the label", () => {
  render(<Input label="Name" labelEnd="5/40" />);
  const end = screen.getByText("5/40");
  const label = screen.getByText("Name");
  expect(end.parentElement).toBe(label.parentElement);
  expect(label.contains(end)).toBe(false);
  expect(screen.getByRole("textbox", { name: "Name" })).toBeTruthy();
});

it("end renders inside the field box, beside the input, which keeps its label", () => {
  render(<Input label="Password" end={<button type="button">Show</button>} />);
  const input = screen.getByRole("textbox", { name: "Password" });
  const box = input.parentElement!;
  expect(box.getAttribute("data-slot")).toBe("input-box");
  expect(box.contains(screen.getByRole("button", { name: "Show" }))).toBe(true);
  // The box carries the border, so the focus ring can follow focus-within.
  expect(box.className).toContain("border");
  expect(box.className).toContain("focus-within:outline-focus");
  expect(input.className).toContain("border-0");
});

it("an error colours the box's border when there is an end", () => {
  render(<Input label="Password" error="No." end={<span>x</span>} />);
  expect(screen.getByRole("textbox").parentElement!.className).toContain("border-danger");
});

it("keeps the caller's own description ahead of the hint and the error", () => {
  render(
    <>
      <p id="rules">At least 8 characters</p>
      <Input label="Password" aria-describedby="rules" error="Too short." />
    </>,
  );
  expect(screen.getByRole("textbox").getAttribute("aria-describedby")).toMatch(/^rules .+-error$/);
  expect(screen.getByRole("textbox", { description: "At least 8 characters Too short." })).toBeTruthy();
});

it("icon draws a decorative icon before the text and indents the field", () => {
  render(<Input label="Link" icon={Lock} readOnly value="x" />);
  const field = screen.getByRole("textbox", { name: "Link" });
  expect(field.className).toContain("ps-12");
  expect(field.parentElement!.querySelector("svg[aria-hidden]")).not.toBeNull();
});

it("without an icon the field is not wrapped or indented", () => {
  render(<Input label="Link" />);
  const field = screen.getByRole("textbox", { name: "Link" });
  expect(field.className).not.toContain("ps-12");
  expect(field.parentElement!.querySelector("svg")).toBeNull();
});

it("icon and end together draw the icon at the start of the box and the end control after the text", () => {
  render(<Input label="Senha" icon={Lock} end={<button type="button">Mostrar</button>} />);
  const box = document.querySelector('[data-slot="input-box"]')!;
  const [first, , last] = [...box.children];
  expect(first!.matches("svg[aria-hidden]")).toBe(true);
  expect(last!.textContent).toBe("Mostrar");
});
