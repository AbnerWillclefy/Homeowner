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
    render(
      createElement(ForgotPassword, {
        request,
        reset: vi.fn(),
        onReset() {},
        onBack() {},
      }),
    );
    expect(container().querySelectorAll("h1")).toHaveLength(1);
    expect(document.activeElement).toBe(heading());
    expect(container().textContent).toContain("Step 1 of 2");
    const first = heading()!.textContent;

    const email = container().querySelector<HTMLInputElement>(
      'input[name="email"]',
    )!;
    email.value = "ana@example.test";
    await act(async () =>
      container()
        .querySelector("form")!
        .dispatchEvent(
          new Event("submit", { bubbles: true, cancelable: true }),
        ),
    );

    expect(request).toHaveBeenCalledWith("ana@example.test");
    expect(container().querySelectorAll("h1")).toHaveLength(1);
    expect(heading()!.textContent).not.toBe(first);
    expect(document.activeElement).toBe(heading());
    expect(container().textContent).toContain("Step 2 of 2");
  });

  it("announces a rule change on the code step once typing pauses", async () => {
    vi.useFakeTimers();
    try {
      const request = vi.fn().mockResolvedValue({ kind: "ok" });
      render(
        createElement(ForgotPassword, {
          request,
          reset: vi.fn(),
          onReset() {},
          onBack() {},
        }),
      );
      await act(async () =>
        container()
          .querySelector("form")!
          .dispatchEvent(
            new Event("submit", { bubbles: true, cancelable: true }),
          ),
      );
      const status = () =>
        container().querySelector('[role="status"]')!.textContent;
      expect(status()).toBe("");

      const password = container().querySelector<HTMLInputElement>(
        'input[name="password"]',
      )!;
      // React tracks the value setter, so go through the prototype's to make the input event count as a change.
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!.call(password, "casa");
      await act(async () => {
        password.dispatchEvent(new Event("input", { bubbles: true }));
        await vi.advanceTimersByTimeAsync(700);
      });
      expect(status()).not.toBe("");
    } finally {
      vi.useRealTimers();
    }
  });
});
