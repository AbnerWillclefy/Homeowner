import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef, useRef, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Dialog } from "./dialog";
import { Menu } from "./menu";
import { SearchField } from "./search-field";
import { Sheet } from "./sheet";
import { Toast, ToastProvider } from "./toast";

// Stands in for (min-width: 768px), the value of --bp-tablet.
function stubViewport(wide: boolean) {
  vi.stubGlobal("matchMedia", () => ({ matches: wide, addEventListener() {}, removeEventListener() {} }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const drawer = () => document.querySelector("[data-vaul-drawer]");

describe("Sheet", () => {
  it("renders the side panel at or above the tablet breakpoint", () => {
    stubViewport(true);
    render(
      <Sheet open onOpenChange={() => {}} title="Filtros" closeLabel="Fechar">
        corpo
      </Sheet>,
    );
    expect(screen.getByRole("dialog", { name: "Filtros" })).toBeTruthy();
    expect(drawer()).toBeNull();
  });

  it("renders the vaul drawer below it", () => {
    stubViewport(false);
    render(
      <Sheet open onOpenChange={() => {}} title="Filtros" closeLabel="Fechar">
        corpo
      </Sheet>,
    );
    expect(drawer()).not.toBeNull();
    expect(screen.getByRole("button", { name: "Fechar" })).toBeTruthy();
  });

  it("stops the bottom drawer's slide-in animation under reduced motion", () => {
    stubViewport(false);
    render(
      <Sheet open onOpenChange={() => {}} title="Filtros" closeLabel="Fechar">
        corpo
      </Sheet>,
    );
    expect(screen.getByRole("dialog", { name: "Filtros" }).className).toContain("motion-reduce:animate-none!");
  });

  it.each([true, false])("Escape closes it (wide: %s)", async (wide) => {
    stubViewport(wide);
    const onOpenChange = vi.fn();
    render(
      <Sheet open onOpenChange={onOpenChange} title="Filtros" closeLabel="Fechar">
        corpo
      </Sheet>,
    );
    await userEvent.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it.each([true, false])("moves focus into the panel when it opens (wide: %s)", async (wide) => {
    stubViewport(wide);
    render(
      <>
        <button>Abrir</button>
        <Sheet open onOpenChange={() => {}} title="Filtros" closeLabel="Fechar">
          corpo
        </Sheet>
      </>,
    );
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("dialog", { name: "Filtros" })));
  });

  it.each([true, false])("Escape clears a search with text, and closes the Sheet once it is empty (wide: %s)", async (wide) => {
    stubViewport(wide);
    const onOpenChange = vi.fn();
    function Search() {
      const [query, setQuery] = useState("");
      return <SearchField label="Buscar" clearLabel="Limpar" value={query} onValueChange={setQuery} />;
    }
    render(
      <Sheet open onOpenChange={onOpenChange} title="Fuso" closeLabel="Fechar">
        <Search />
      </Sheet>,
    );
    const field = screen.getByRole<HTMLInputElement>("searchbox");
    await userEvent.type(field, "belem");
    await userEvent.keyboard("{Escape}");
    expect(field.value).toBe("");
    expect(onOpenChange).not.toHaveBeenCalled();
    await userEvent.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("swaps panel for drawer when the viewport crosses the breakpoint, staying open", () => {
    let matches = true;
    let listener = () => {};
    vi.stubGlobal("matchMedia", () => ({
      get matches() {
        return matches;
      },
      addEventListener: (_: string, l: () => void) => (listener = l),
      removeEventListener() {},
    }));
    const onOpenChange = vi.fn();
    render(
      <Sheet open onOpenChange={onOpenChange} title="Filtros" closeLabel="Fechar">
        corpo
      </Sheet>,
    );
    expect(drawer()).toBeNull();
    act(() => {
      matches = false;
      listener();
    });
    expect(drawer()).not.toBeNull();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("returns focus to the trigger from the side panel", async () => {
    stubViewport(true);
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <Sheet open={open} onOpenChange={setOpen} title="Filtros" closeLabel="Fechar" trigger={<button>Abrir</button>}>
          corpo
        </Sheet>
      );
    }
    render(<Harness />);
    const trigger = screen.getByRole("button", { name: "Abrir" });
    await userEvent.click(trigger);
    expect(screen.getByRole("dialog")).toBeTruthy();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it.each([true, false])("returns focus to returnFocusRef when opened without a trigger (wide: %s)", async (wide) => {
    stubViewport(wide);
    function Harness() {
      const [open, setOpen] = useState(false);
      const ref = useRef<HTMLButtonElement>(null);
      return (
        <>
          <button ref={ref} onClick={() => setOpen(true)}>
            Abrir
          </button>
          <Sheet open={open} onOpenChange={setOpen} title="Filtros" closeLabel="Fechar" returnFocusRef={ref}>
            corpo
          </Sheet>
        </>
      );
    }
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: "Abrir" }));
    await userEvent.click(screen.getByRole("button", { name: "Fechar" }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Abrir" })));
  });
});

describe("Sheet slots and modes", () => {
  it.each([true, false])("draws leading and tools in the header (wide: %s)", (wide) => {
    stubViewport(wide);
    render(
      <Sheet open onOpenChange={() => {}} title="Filtros" closeLabel="Fechar" leading={<i data-testid="lead" />} tools={<b data-testid="tool" />}>
        corpo
      </Sheet>,
    );
    const header = screen.getByRole("heading", { name: "Filtros" }).closest("header")!;
    expect(header.contains(screen.getByTestId("lead"))).toBe(true);
    expect(header.contains(screen.getByTestId("tool"))).toBe(true);
  });

  it.each([true, false])("draws the eyebrow above the title and outside its name (wide: %s)", (wide) => {
    stubViewport(wide);
    render(
      <Sheet open onOpenChange={() => {}} title="17 a 23 de nov." eyebrow="Resumo da semana" closeLabel="Fechar">
        corpo
      </Sheet>,
    );
    const title = screen.getByRole("heading", { name: "17 a 23 de nov." });
    expect(title.previousElementSibling?.textContent).toBe("Resumo da semana");
  });

  it.each([true, false])("dismissible={false} ignores Escape and disables the close button (wide: %s)", async (wide) => {
    stubViewport(wide);
    const onOpenChange = vi.fn();
    render(
      <Sheet open onOpenChange={onOpenChange} title="Filtros" closeLabel="Fechar" dismissible={false}>
        corpo
      </Sheet>,
    );
    await userEvent.keyboard("{Escape}");
    expect(onOpenChange).not.toHaveBeenCalled();
    expect((screen.getByRole("button", { name: "Fechar" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it.each([true, false])("closeButton={false} draws no close button, and Escape still closes (wide: %s)", async (wide) => {
    stubViewport(wide);
    const onOpenChange = vi.fn();
    render(
      <Sheet open onOpenChange={onOpenChange} title="Filtros" closeLabel="Fechar" closeButton={false}>
        corpo
      </Sheet>,
    );
    expect(screen.queryByRole("button", { name: "Fechar" })).toBeNull();
    await userEvent.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('size="full" sets the 92% height on the drawer, auto does not', () => {
    stubViewport(false);
    const { rerender } = render(
      <Sheet open onOpenChange={() => {}} title="Filtros" closeLabel="Fechar" size="full">
        corpo
      </Sheet>,
    );
    expect(screen.getByRole("dialog").className).toContain("h-[92dvh]");
    rerender(
      <Sheet open onOpenChange={() => {}} title="Filtros" closeLabel="Fechar">
        corpo
      </Sheet>,
    );
    expect(screen.getByRole("dialog").className).not.toContain("h-[92dvh]");
  });

  it.each([true, false])("a Menu item in tools can be chosen with the keyboard (wide: %s)", async (wide) => {
    stubViewport(wide);
    const onSelect = vi.fn();
    render(
      <Sheet open onOpenChange={() => {}} title="Filtros" closeLabel="Fechar" tools={<Menu label="Mais ações" closeLabel="Fechar menu" items={[{ label: "Trocar", onSelect }]} />}>
        corpo
      </Sheet>,
    );
    screen.getByRole("button", { name: "Mais ações" }).focus();
    await userEvent.keyboard("{Enter}");
    const item = await screen.findByRole(wide ? "menuitem" : "button", { name: "Trocar" });
    if (wide) await userEvent.keyboard("{ArrowDown}");
    else for (let i = 0; i < 4 && document.activeElement !== item; i++) await userEvent.tab();
    expect(document.activeElement).toBe(item);
    await userEvent.keyboard("{Enter}");
    expect(onSelect).toHaveBeenCalled();
  });
});

describe("Sheet header", () => {
  // The exact header every other Sheet of both apps draws: the opt-in props must not move a byte of it.
  it.each([true, false])("is unchanged without headerLayout and titleRef (wide: %s)", (wide) => {
    stubViewport(wide);
    render(
      <Sheet open onOpenChange={() => {}} title="Filtros" subtitle="3 itens" eyebrow="Resumo" closeLabel="Fechar" leading={<i />} tools={<b />}>
        corpo
      </Sheet>,
    );
    const header = screen.getByRole("heading", { name: "Filtros" }).closest("header")!;
    const close = screen.getByRole("button", { name: "Fechar" }).outerHTML;
    expect(header.outerHTML.replace(close, "<close>").replace(/ id="[^"]*"/g, "")).toBe(
      `<header class="flex items-start justify-between gap-4 ${wide ? "px-6" : "px-4"} pt-4 pb-2 tablet:pt-6">` +
        `<i></i><div class="flex min-w-0 flex-1 flex-col gap-1">` +
        `<span data-slot="section-heading" class="label flex items-center gap-1 text-text-muted">Resumo</span>` +
        `<h2 class="section-title m-0">Filtros</h2><p class="body m-0 text-text-muted">3 itens</p>` +
        `</div><b></b><close></header>`,
    );
  });

  it.each([true, false])('headerLayout="stacked" puts leading above a centred title block (wide: %s)', (wide) => {
    stubViewport(wide);
    render(
      <Sheet open onOpenChange={() => {}} title="Entrar" subtitle="corpo" closeLabel="Fechar" closeButton={false} leading={<i data-testid="lead" />} headerLayout="stacked">
        {null}
      </Sheet>,
    );
    const title = screen.getByRole("heading", { name: "Entrar" });
    const header = title.closest("header")!;
    expect([...header.children]).toEqual([screen.getByTestId("lead"), title.parentElement]);
    expect(header.className.split(" ")).toEqual(expect.arrayContaining(["flex-col", "items-center"]));
    expect(title.parentElement!.className.split(" ")).toEqual(expect.arrayContaining(["items-center", "text-center"]));
  });

  it.each([true, false])('headerLayout="stacked" scrolls header and footer together, inside the panel (wide: %s)', (wide) => {
    stubViewport(wide);
    render(
      <Sheet open onOpenChange={() => {}} title="Entrar" closeLabel="Fechar" headerLayout="stacked" footer={<b data-testid="foot" />}>
        corpo
      </Sheet>,
    );
    const panel = screen.getByRole("dialog");
    const scroller = screen.getByRole("heading", { name: "Entrar" }).closest(".overflow-y-auto")!;
    expect(scroller).not.toBe(panel);
    expect(panel.contains(scroller) && scroller.contains(screen.getByTestId("foot"))).toBe(true);
  });

  it.each([true, false])('headerLayout="stacked" keeps tools and the close button on their own row above (wide: %s)', (wide) => {
    stubViewport(wide);
    render(
      <Sheet open onOpenChange={() => {}} title="Entrar" closeLabel="Fechar" tools={<b data-testid="tool" />} headerLayout="stacked">
        corpo
      </Sheet>,
    );
    const row = screen.getByRole("button", { name: "Fechar" }).parentElement!;
    expect(row).toBe(screen.getByTestId("tool").parentElement);
    expect(row.className.split(" ")).toEqual(expect.arrayContaining(["order-first", "self-end"]));
  });

  it.each([true, false])("titleRef gets the title, which can then take focus (wide: %s)", async (wide) => {
    stubViewport(wide);
    const ref = createRef<HTMLHeadingElement>();
    render(
      <Sheet open onOpenChange={() => {}} title="Entrar" closeLabel="Fechar" titleRef={ref}>
        corpo
      </Sheet>,
    );
    const title = screen.getByRole("heading", { name: "Entrar" });
    expect(ref.current).toBe(title);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("dialog")));
    act(() => ref.current!.focus());
    expect(document.activeElement).toBe(title);
  });
});

describe("Dialog", () => {
  it("confirm calls onConfirm and Escape closes it", async () => {
    const onOpenChange = vi.fn();
    const onConfirm = vi.fn();
    render(
      <Dialog
        open
        onOpenChange={onOpenChange}
        title="Excluir?"
        description="Não dá para desfazer."
        cancelLabel="Cancelar"
        confirmLabel="Excluir"
        onConfirm={onConfirm}
      />,
    );
    expect(screen.getByRole("alertdialog", { name: "Excluir?" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Excluir" }));
    expect(onConfirm).toHaveBeenCalled();
    onOpenChange.mockClear();
    await userEvent.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe("scrim", () => {
  const scrim = () => document.querySelector('[data-slot="scrim"]');

  it.each([true, false])("the Sheet overlay is the dark scrim token (wide: %s)", (wide) => {
    stubViewport(wide);
    render(<Sheet open onOpenChange={() => {}} title="Filtros" closeLabel="Fechar">corpo</Sheet>);
    expect(scrim()!.className).toContain("bg-scrim");
    expect(scrim()!.className).not.toContain("bg-text/");
  });

  it("the Dialog overlay is the dark scrim token", () => {
    render(<Dialog open onOpenChange={() => {}} title="Excluir?" description="d" cancelLabel="n" confirmLabel="s" onConfirm={() => {}} />);
    expect(scrim()!.className).toContain("bg-scrim");
    expect(scrim()!.className).not.toContain("bg-text/");
  });
});

describe("Sheet hosts the Toasts", () => {
  type Props = { open?: boolean; inner?: boolean; footer?: boolean };

  function Toasted({ open = true, inner, footer }: Props) {
    return (
      <ToastProvider label="Notificações">
        <Sheet open={open} onOpenChange={() => {}} title="Histórico" closeLabel="Fechar" footer={footer && <button>Salvar</button>}>
          corpo
          {inner !== undefined && (
            <Sheet open={inner} onOpenChange={() => {}} title="Corrigir" closeLabel="Fechar">
              corpo
            </Sheet>
          )}
        </Sheet>
        <Toast open onOpenChange={() => {}} tone="positive" title="Salvo" closeLabel="Dispensar" action={{ label: "Desfazer", altText: "Desfazer", onClick: () => {} }} />
      </ToastProvider>
    );
  }

  // getByRole skips what an open modal hides from assistive technology.
  const undo = () => screen.getByRole("button", { name: "Desfazer" });
  const hostedBy = () => undo().closest('[data-slot="sheet"]')?.querySelector("h2")?.textContent ?? null;

  it.each([true, false])("keeps the Toast's action reachable inside an open Sheet (wide: %s)", (wide) => {
    stubViewport(wide);
    render(<Toasted />);
    expect(hostedBy()).toBe("Histórico");
  });

  it.each([true, false])("gives the Toast back to the page when it closes (wide: %s)", (wide) => {
    stubViewport(wide);
    const { rerender } = render(<Toasted />);
    rerender(<Toasted open={false} />);
    expect(undo().closest('[data-slot="sheet"]')).toBeNull();
  });

  // `data-toast-dock` is what puts the viewport in the flow (toast.tsx); the browser spec checks it covers no button.
  it.each([true, false])("docks the Toast right before a footer, after the body (wide: %s)", (wide) => {
    stubViewport(wide);
    render(<Toasted footer />);
    const dock = undo().closest("[data-toast-dock]");
    expect(dock?.nextElementSibling?.tagName).toBe("FOOTER");
    expect(dock?.previousElementSibling?.textContent).toBe("corpo");
  });

  it.each([true, false])("leaves the Toast floating, between header and body, without a footer (wide: %s)", (wide) => {
    stubViewport(wide);
    render(<Toasted />);
    expect(undo().closest("[data-toast-dock]")).toBeNull();
    expect(undo().closest("[data-vaul-no-drag]")?.previousElementSibling?.tagName).toBe("HEADER");
  });

  // vaul drags the drawer from anything inside it that does not opt out, so a swipe on the Toast would move the Sheet.
  it("keeps a drag on the Toast from dragging the drawer", () => {
    stubViewport(false);
    render(<Toasted />);
    expect(undo().closest("[data-vaul-no-drag]")).not.toBeNull();
  });

  it("lets go of the Toast while it is still leaving the screen", () => {
    stubViewport(true);
    const real = window.getComputedStyle;
    // Radix keeps the panel mounted while its animation name changes on close; jsdom has no animations.
    vi.spyOn(window, "getComputedStyle").mockImplementation((element) => {
      const style = real(element);
      return Object.defineProperty(style, "animationName", { get: () => (element.getAttribute("data-state") === "closed" ? "out" : "in") });
    });
    const { rerender } = render(<Toasted />);
    rerender(<Toasted open={false} />);
    expect(document.querySelector('[data-slot="sheet"]')).not.toBeNull();
    // The closing panel still hides the page, so the role query has to look past that.
    expect(screen.getByRole("button", { name: "Desfazer", hidden: true }).closest('[data-slot="sheet"]')).toBeNull();
  });

  it.each([true, false])("hands the Toast from an inner Sheet back to the outer one (wide: %s)", (wide) => {
    stubViewport(wide);
    const { rerender } = render(<Toasted inner={false} />);
    rerender(<Toasted inner />);
    expect(hostedBy()).toBe("Corrigir");
    rerender(<Toasted inner={false} />);
    expect(hostedBy()).toBe("Histórico");
  });

  it.each([
    ["one Sheet", undefined, "Histórico"],
    ["a Sheet in a Sheet", true, "Corrigir"],
  ])("follows %s across the tablet breakpoint", (_name, inner, top) => {
    let matches = true;
    const listeners = new Set<() => void>();
    vi.stubGlobal("matchMedia", () => ({
      get matches() {
        return matches;
      },
      addEventListener: (_: string, l: () => void) => listeners.add(l),
      removeEventListener: (_: string, l: () => void) => listeners.delete(l),
    }));
    render(<Toasted inner={inner} />);
    expect(hostedBy()).toBe(top);
    act(() => {
      matches = false;
      listeners.forEach((l) => l());
    });
    expect(drawer()).not.toBeNull();
    expect(hostedBy()).toBe(top);
  });
});
