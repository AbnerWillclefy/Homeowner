import { cleanup, render, screen } from "@testing-library/react";
import { Check } from "lucide-react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Button } from "./button";
import { Switch } from "./switch";

afterEach(cleanup);

describe("Button", () => {
  it("defaults to type=button, and loading is busy and aria-disabled but keeps the focus", () => {
    const { rerender } = render(<Button>Salvar</Button>);
    const b = screen.getByRole("button", { name: "Salvar" }) as HTMLButtonElement;
    expect(b.type).toBe("button");
    b.focus();
    rerender(<Button loading>Salvar</Button>);
    // jsdom keeps focus on a disabled element where a browser drops it, so the attribute is what can fail here.
    expect(b.disabled).toBe(false);
    expect(document.activeElement).toBe(b);
    expect(b.getAttribute("aria-disabled")).toBe("true");
    expect(b.getAttribute("aria-busy")).toBe("true");
  });

  it("a loading button ignores click, Enter and Space", async () => {
    const onClick = vi.fn();
    render(
      <Button loading onClick={onClick}>
        Salvar
      </Button>,
    );
    await userEvent.click(screen.getByRole("button"));
    screen.getByRole("button").focus();
    await userEvent.keyboard("{Enter} ");
    expect(onClick).not.toHaveBeenCalled();
  });

  it("a loading submit button holds back Enter in a field of its form", async () => {
    const submit = vi.fn((e: { preventDefault: () => void }) => e.preventDefault());
    render(
      <form onSubmit={submit}>
        <input aria-label="Nome" />
        <Button type="submit" loading>
          Salvar
        </Button>
      </form>,
    );
    await userEvent.type(screen.getByRole("textbox"), "{Enter}");
    await userEvent.click(screen.getByRole("button"));
    expect(submit).not.toHaveBeenCalled();
  });

  it("loading wins over disabled, so a button another flag also disables keeps the focus", () => {
    render(
      <Button loading disabled>
        Salvar
      </Button>,
    );
    expect((screen.getByRole("button") as HTMLButtonElement).disabled).toBe(false);
  });

  it("a loading button shows the spinner in place of its icon", () => {
    const { container } = render(
      <Button icon={Check} loading>
        Salvar
      </Button>,
    );
    expect(container.querySelectorAll("svg")).toHaveLength(1);
  });

  it("asChild renders the child instead of a button", () => {
    render(
      <Button asChild>
        <a href="/x">Abrir</a>
      </Button>,
    );
    expect(screen.getByRole("link", { name: "Abrir" })).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("Switch", () => {
  it("is named by its label and Space toggles it", async () => {
    const onChange = vi.fn();
    render(<Switch label="Avisos" onCheckedChange={onChange} />);
    screen.getByRole("switch", { name: "Avisos" }).focus();
    await userEvent.keyboard(" ");
    expect(onChange).toHaveBeenCalledWith(true);
  });
});

describe("Button phone height", () => {
  // jsdom computes no heights: the showcase screenshot is the visual proof.
  it.each([
    ["sm", true],
    ["md", true],
    ["lg", false],
  ] as const)("size %s is drawn at control-lg on a phone: %s", (size, grows) => {
    render(<Button size={size}>Salvar</Button>);
    const cls = screen.getByRole("button").className;
    expect(cls.includes("max-tablet:h-control-lg")).toBe(grows);
    expect(cls.includes("pointer-coarse:h-control-lg")).toBe(grows);
  });
});
