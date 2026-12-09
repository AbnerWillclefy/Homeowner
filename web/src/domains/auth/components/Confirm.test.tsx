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

    container().querySelector<HTMLInputElement>('input[name="code"]')!.value = "123456";
    await act(async () => container().querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));

    expect(container().querySelectorAll("h1")).toHaveLength(1);
    expect(container().querySelector("h1")!.textContent).toBe("Account created!");
    expect(document.activeElement).toBe(container().querySelector("h1"));
    expect(onConfirmed).not.toHaveBeenCalled();
    act(() => container().querySelector("button")!.click());
    expect(onConfirmed).toHaveBeenCalledWith("ana@example.test");
  });
});
