import { ThumbsDown, ThumbsUp } from "lucide-react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MultiSegmentedControl, SegmentedControl } from "./segmented-control";

// Vitest globals are off, so testing-library does not clean up on its own.
afterEach(cleanup);

function setup() {
  const onValueChange = vi.fn();
  render(
    <SegmentedControl
      label="L"
      value="a"
      onValueChange={onValueChange}
      options={[
        { value: "a", label: "A" },
        { value: "b", label: "B" },
      ]}
    />,
  );
  return onValueChange;
}

it("ignores a press on the active option so one stays selected", () => {
  const onValueChange = setup();
  fireEvent.click(screen.getByRole("radio", { name: "A" }));
  expect(onValueChange).not.toHaveBeenCalled();
});

it("reports another option's value", () => {
  const onValueChange = setup();
  fireEvent.click(screen.getByRole("radio", { name: "B" }));
  expect(onValueChange).toHaveBeenCalledWith("b");
});

it("draws each item at 38px on a phone so the group is 48 with padding and border", () => {
  setup();
  expect(screen.getByRole("radio", { name: "A" }).className).toContain("max-tablet:h-[38px]");
});

it("names an item by its ariaLabel when it has one", () => {
  render(<SegmentedControl label="L" value="1" onValueChange={() => {}} options={[{ value: "1", label: "1", ariaLabel: "Muito leve" }, { value: "2", label: "2" }]} />);
  expect(screen.getByRole("radio", { name: "Muito leve" }).textContent).toBe("1");
  expect(screen.getByRole("radio", { name: "2" })).toBeTruthy();
});

it("iconOnly draws the icon and keeps the label as the accessible name", () => {
  render(
    <SegmentedControl
      iconOnly
      label="L"
      value="a"
      onValueChange={() => {}}
      options={[
        { value: "a", label: "Like", icon: ThumbsUp },
        { value: "b", label: "Dislike", icon: ThumbsDown },
      ]}
    />,
  );
  const like = screen.getByRole("radio", { name: "Like" });
  expect(like.textContent).toBe("");
  expect(like.querySelector("svg")).not.toBeNull();
  expect(like.className).toContain("w-11");
});

it("an icon next to the label keeps the label as text", () => {
  render(<SegmentedControl label="L" value="a" onValueChange={() => {}} options={[{ value: "a", label: "Like", icon: ThumbsUp }]} />);
  const like = screen.getByRole("radio", { name: "Like" });
  expect(like.textContent).toBe("Like");
  expect(like.querySelector("svg")).not.toBeNull();
});

it("disabled makes every item inert and keeps the selection", () => {
  const onValueChange = vi.fn();
  render(<SegmentedControl disabled label="L" value="a" onValueChange={onValueChange} options={[{ value: "a", label: "A" }, { value: "b", label: "B" }]} />);
  const b = screen.getByRole("radio", { name: "B" });
  expect((b as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(b);
  expect(onValueChange).not.toHaveBeenCalled();
  expect(screen.getByRole("radio", { name: "A" }).getAttribute("aria-checked")).toBe("true");
});

it("MultiSegmentedControl presses several options and releases one", () => {
  const onValueChange = vi.fn();
  render(
    <MultiSegmentedControl
      label="Days"
      value={["a"]}
      onValueChange={onValueChange}
      options={[
        { value: "a", label: "A", ariaLabel: "Alpha" },
        { value: "b", label: "B" },
      ]}
    />,
  );
  expect(screen.getByRole("button", { name: "Alpha" }).getAttribute("aria-pressed")).toBe("true");
  // The name is text, so axe's label-content-name-mismatch does not compare it with the short label.
  expect(screen.getByRole("button", { name: "Alpha" }).hasAttribute("aria-label")).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "B" }));
  expect(onValueChange).toHaveBeenLastCalledWith(["a", "b"]);
  fireEvent.click(screen.getByRole("button", { name: "Alpha" }));
  expect(onValueChange).toHaveBeenLastCalledWith([]);
});

it("compact keeps the items 32px on a phone, the default sizes them to 48px overall", () => {
  const options = [{ value: "a", label: "A" }, { value: "b", label: "B" }];
  const { rerender } = render(<SegmentedControl label="L" value="a" onValueChange={() => {}} options={options} />);
  expect(screen.getByRole("radio", { name: "A" }).className).toContain("max-tablet:h-[38px]");
  rerender(<SegmentedControl label="L" value="a" onValueChange={() => {}} options={options} compact />);
  expect(screen.getByRole("radio", { name: "A" }).className).not.toContain("max-tablet:h-[38px]");
});
