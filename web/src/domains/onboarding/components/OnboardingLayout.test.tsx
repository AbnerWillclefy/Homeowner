// @vitest-environment jsdom
import { act, createElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { mountWithI18n } from "../../../shared/ui/testing";

vi.mock("../../../app/components/AuthProvider", () => ({ useAppAuth: () => ({ state: { kind: "signed-in", email: "ana@example.com" }, signOut: () => {} }) }));
vi.mock("../../../app/components/HealthBanner", () => ({ HealthBanner: () => null }));
const { OnboardingLayout } = await import("./OnboardingLayout");

describe("OnboardingLayout", () => {
  const { render, container } = mountWithI18n();
  const foot = () => container().querySelector('[data-slot="onboarding-foot"]')!;
  const layout = (failure?: { message: string; onRetry: () => void }) =>
    createElement(OnboardingLayout, {
      step: 2,
      total: 5,
      stepName: "Baseline",
      heading: "Question",
      headingRef: { current: null },
      subtitle: "Why",
      children: "fields",
      failure,
      actions: createElement("button", { type: "button" }, "Continue"),
    });

  it("puts a failure and its Retry in the foot, above the actions", () => {
    const onRetry = vi.fn();
    render(layout({ message: "It failed", onRetry }));
    expect(container().querySelectorAll('[role="alert"]')).toHaveLength(1);
    expect(foot().querySelector('[role="alert"]')!.textContent).toContain("It failed");
    const buttons = [...foot().querySelectorAll("button")];
    expect(buttons.map((button) => button.textContent)).toEqual(["Try again", "Continue", "Use another account"]);
    act(() => buttons[0]!.click());
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("has no alert without a failure", () => {
    render(layout());
    expect(container().querySelector('[role="alert"]')).toBeNull();
    expect(foot().textContent).toContain("Continue");
  });
});
