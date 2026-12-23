import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LogOut } from "lucide-react";
import { useRef, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { Dialog, type DialogProps } from "./dialog";

const base: DialogProps = { open: true, onOpenChange: () => {}, title: "Sair?", description: "Não dá para desfazer.", cancelLabel: "Cancelar", confirmLabel: "Sair", onConfirm: () => {} };
const buttons = () => within_dialog().map((b) => b.textContent);
const within_dialog = () => [...document.querySelectorAll<HTMLButtonElement>('[data-slot="dialog"] button')];

describe("Dialog", () => {
  it("inline puts Cancel before confirm, stacked puts confirm first at full width", () => {
    const { unmount } = render(<Dialog {...base} />);
    expect(buttons()).toEqual(["Cancelar", "Sair"]);
    unmount();
    render(<Dialog {...base} layout="stacked" />);
    expect(buttons()).toEqual(["Sair", "Cancelar"]);
    expect(within_dialog().every((b) => b.className.includes("w-full"))).toBe(true);
  });

  it("draws the icon tile above the title, only when given an icon", () => {
    const { unmount } = render(<Dialog {...base} />);
    expect(document.querySelector('[data-slot="dialog-icon"]')).toBeNull();
    unmount();
    render(<Dialog {...base} icon={LogOut} />);
    expect(document.querySelector('[data-slot="dialog-icon"] svg')).not.toBeNull();
  });

  it("takes a node as the description and names the dialog by it", () => {
    render(<Dialog {...base} description={<><p>Primeiro</p><ul><li>Item</li></ul></>} />);
    expect(screen.getByRole("alertdialog", { description: /Primeiro/ })).toBeTruthy();
    expect(screen.getByRole("listitem")).toBeTruthy();
  });

  it("confirm closes it by itself unless the caller passes pending", async () => {
    const onOpenChange = vi.fn();
    const { unmount } = render(<Dialog {...base} onOpenChange={onOpenChange} />);
    await userEvent.click(screen.getByRole("button", { name: "Sair" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    unmount();

    onOpenChange.mockClear();
    const onConfirm = vi.fn();
    render(<Dialog {...base} onOpenChange={onOpenChange} onConfirm={onConfirm} pending={false} />);
    await userEvent.click(screen.getByRole("button", { name: "Sair" }));
    expect(onConfirm).toHaveBeenCalledOnce();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog")).toBeTruthy();
  });

  it("pending shows the spinner, turns both buttons off and ignores Escape", async () => {
    const onOpenChange = vi.fn();
    render(<Dialog {...base} onOpenChange={onOpenChange} pending />);
    const [cancel, confirm] = within_dialog();
    expect(cancel!.disabled).toBe(true);
    expect(confirm!.getAttribute("aria-disabled")).toBe("true");
    expect(confirm!.getAttribute("aria-busy")).toBe("true");
    await userEvent.keyboard("{Escape}");
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("starts on Cancel and returns focus to returnFocusRef on close", async () => {
    function Host() {
      const [open, setOpen] = useState(false);
      const ref = useRef<HTMLButtonElement>(null);
      return (
        <>
          <button ref={ref} type="button" onClick={() => setOpen(true)}>opener</button>
          <button type="button">other</button>
          <Dialog {...base} open={open} onOpenChange={setOpen} returnFocusRef={ref} />
        </>
      );
    }
    render(<Host />);
    await userEvent.click(screen.getByRole("button", { name: "opener" }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancelar" })));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "opener" })));
  });
});
