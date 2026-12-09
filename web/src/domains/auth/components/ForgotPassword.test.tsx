// @vitest-environment jsdom
import { act, createElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { mountWithI18n } from "../../../shared/ui/testing";
import { ForgotPassword } from "./ForgotPassword";

describe("ForgotPassword", () => {
  const { render, container } = mountWithI18n();
  const heading = () => container().querySelector("h1");

  it("has one h1 per step and moves focus to the new one when the code is requested", async () => {
    const request = vi.fn().mockResolvedValue({ kind: "ok" });
    render(createElement(ForgotPassword, { request, reset: vi.fn(), onReset() {}, onBack() {} }));
    expect(container().querySelectorAll("h1")).toHaveLength(1);
    expect(document.activeElement).toBe(heading());
    const first = heading()!.textContent;

    const email = container().querySelector<HTMLInputElement>('input[name="email"]')!;
    email.value = "ana@example.test";
    await act(async () => container().querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));

    expect(request).toHaveBeenCalledWith("ana@example.test");
    expect(container().querySelectorAll("h1")).toHaveLength(1);
    expect(heading()!.textContent).not.toBe(first);
    expect(document.activeElement).toBe(heading());
  });
});
