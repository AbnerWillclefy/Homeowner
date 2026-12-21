// @vitest-environment jsdom
import { act, createElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { mountWithI18n } from "../../../shared/ui/testing";
import { ToastContext } from "../../../shared/ui/useToast";
import { ForgotPassword } from "./ForgotPassword";

const show = vi.fn();

/** ForgotPassword inside the toast context it needs for "a new code is on its way". */
function forgot(props: Partial<React.ComponentProps<typeof ForgotPassword>>) {
  return createElement(
    ToastContext.Provider,
    { value: { show, dismiss: vi.fn() } as never },
    createElement(ForgotPassword, { request: vi.fn(), reset: vi.fn(), onReset() {}, onBack() {}, ...props }),
  );
}

describe("ForgotPassword", () => {
  const { render, container } = mountWithI18n();
  const heading = () => container().querySelector("h1");

  it("has one h1 per step and moves focus to the new one when the code is requested", async () => {
    const request = vi.fn().mockResolvedValue({ kind: "ok" });
    render(
      forgot({ request }),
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
        forgot({ request }),
      );
      container().querySelector<HTMLInputElement>('input[name="email"]')!.value = "ana@example.test";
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

  const fieldValue = (name: string) => container().querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
  const byName = (name: string) => [...container().querySelectorAll("button")].find((b) => b.textContent === name || b.getAttribute("aria-label") === name);
  const submit = () =>
    act(async () => void container().querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  async function toCodeStep(props: Parameters<typeof forgot>[0] = {}) {
    render(forgot({ request: vi.fn().mockResolvedValue({ kind: "ok" }), ...props }));
    fieldValue("email").value = "ana@example.test";
    await submit();
  }

  it("prefills step 1 with the email it was opened with", () => {
    render(forgot({ initialEmail: "ana@example.test" }));
    expect(fieldValue("email").value).toBe("ana@example.test");
  });

  it("goes back from step 2 to step 1 with the email kept, without leaving the screen", async () => {
    const onBack = vi.fn();
    await toCodeStep({ onBack });
    await act(async () => byName("Back")!.click());
    expect(onBack).not.toHaveBeenCalled();
    expect(container().querySelectorAll("h1")).toHaveLength(1);
    expect(container().textContent).toContain("Step 1 of 2");
    expect(fieldValue("email").value).toBe("ana@example.test");
    expect(document.activeElement).toBe(heading());
  });

  it("hands the typed email to onBack from step 1", async () => {
    const onBack = vi.fn();
    render(forgot({ onBack }));
    fieldValue("email").value = " ana@example.test ";
    await act(async () => byName("Back")!.click());
    expect(onBack).toHaveBeenCalledWith("ana@example.test");
  });

  it("sends another code to the same email while holding Save new password, and does not reset", async () => {
    let finish!: (r: { kind: "ok" }) => void;
    const request = vi
      .fn()
      .mockResolvedValueOnce({ kind: "ok" })
      .mockReturnValueOnce(new Promise((r) => (finish = r)));
    const reset = vi.fn();
    await toCodeStep({ request, reset });
    await act(async () => byName("Send another code")!.click());
    expect(request).toHaveBeenCalledTimes(2);
    expect(request).toHaveBeenLastCalledWith("ana@example.test");
    expect(byName("Save new password")!.disabled).toBe(true);
    expect(byName("Send another code")!.getAttribute("aria-busy")).toBe("true");
    expect(byName("Back")!.disabled).toBe(true);
    await act(async () => finish({ kind: "ok" }));
    expect(byName("Save new password")!.disabled).toBe(false);
    expect(show).toHaveBeenCalledWith({ messageKey: "confirm.resent", tone: "success" });
    expect(reset).not.toHaveBeenCalled();
  });

  it.each([
    ["rate-limited", "Too many code requests. Wait a little, then try again."],
    ["network", "No connection. Try again when the internet is back."],
  ])("shows a %s resend as a banner above the buttons", async (kind, words) => {
    const request = vi.fn().mockResolvedValueOnce({ kind: "ok" }).mockResolvedValueOnce({ kind });
    await toCodeStep({ request });
    await act(async () => byName("Send another code")!.click());
    const banner = [...container().querySelectorAll('[role="alert"],[role="status"]')].find((e) => e.textContent === words)!;
    expect(banner).toBeDefined();
    expect(banner.compareDocumentPosition(byName("Save new password")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("words a rate-limited save as too many attempts, not too many code requests", async () => {
    const reset = vi.fn().mockResolvedValue({ kind: "rate-limited" });
    await toCodeStep({ reset });
    fieldValue("code").value = "123456";
    fieldValue("password").value = "Casa-Nova-2026!x";
    await submit();
    expect(reset).toHaveBeenCalled();
    expect(container().textContent).toContain("Too many attempts. Wait a few minutes, then try again.");
    expect(container().textContent).not.toContain("Too many code requests");
  });

  it("shows an expired code on the code field and offers no Start again", async () => {
    const reset = vi.fn().mockResolvedValue({ kind: "expired-code" });
    await toCodeStep({ reset });
    fieldValue("code").value = "123456";
    fieldValue("password").value = "Casa-Nova-2026!x";
    await submit();
    expect(reset).toHaveBeenCalled();
    expect(container().textContent).toContain("That code has expired. Request a new code and use the latest email.");
    expect(byName("Start again")).toBeUndefined();
  });
});
