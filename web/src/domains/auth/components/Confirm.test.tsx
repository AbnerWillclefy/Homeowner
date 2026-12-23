// @vitest-environment jsdom
import { act, createElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { mountWithI18n } from "../../../shared/ui/testing";
import { ToastContext } from "../../../shared/ui/useToast";
import { Confirm } from "./Confirm";

describe("Confirm", () => {
  const { render, container } = mountWithI18n();

  it("turns into the account-created step after the code is accepted, with focus on its h1, and its button goes on", async () => {
    const onConfirmed = vi.fn();
    const confirm = createElement(Confirm, { email: "ana@example.test", confirm: vi.fn().mockResolvedValue({ kind: "ok" }), resend: vi.fn(), onConfirmed, onBack() {} });
    render(createElement(ToastContext.Provider, { value: { show: vi.fn(), dismiss: vi.fn() } as never }, confirm));
    expect(container().querySelectorAll("h1")).toHaveLength(1);
    expect(onConfirmed).not.toHaveBeenCalled();
    expect(container().querySelector('[data-testid="confetti"]')).toBeNull();

    container().querySelector<HTMLInputElement>('input[name="code"]')!.value = "123456";
    await act(async () => container().querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));

    expect(container().querySelectorAll("h1")).toHaveLength(1);
    expect(container().querySelector("h1")!.textContent).toBe("Account created!");
    expect(document.activeElement).toBe(container().querySelector("h1"));
    expect(onConfirmed).not.toHaveBeenCalled();
    // The check sits on the house (the artboard), not in the hero's corner, and the confetti falls behind it.
    expect(container().querySelector('[data-testid="confetti"]')).not.toBeNull();
    expect(container().querySelector('[data-testid="hero-badge"] .lucide-circle-check')).not.toBeNull();
    act(() => container().querySelector("button")!.click());
    expect(onConfirmed).toHaveBeenCalledWith("ana@example.test");
  });
});
