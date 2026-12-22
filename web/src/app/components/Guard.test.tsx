// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../../shared/i18n";
import type { OnboardingProblem } from "../../domains/onboarding/logic/onboardingState";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  problem: "offline" as OnboardingProblem,
  onboardingRetry: vi.fn(),
  healthRetry: vi.fn(),
}));

vi.mock("./AuthProvider", () => ({
  useAppAuth: () => ({ state: { kind: "signed-in" }, signedOutOnPurpose: false }),
}));
vi.mock("./HealthProvider", () => ({
  useHealthStatus: () => ({ state: { kind: "unreachable" }, retry: mocks.healthRetry }),
}));
vi.mock("../../domains/invite/components/PendingInviteProvider", () => ({ useInvite: () => ({ token: null }) }));
vi.mock("./SessionProvider", () => {
  const session = () => ({
    onboarding: { state: { kind: "problem", problem: mocks.problem }, retry: mocks.onboardingRetry },
    steps: [],
  });
  return {
    SessionProvider: ({ children }: { children: unknown }) => children,
    useOptionalSession: session,
    useSession: session,
  };
});

const { Guard } = await import("./Guard");

let container: HTMLElement;
let root: Root;

const show = () => {
  act(() => root.render(createElement(I18nProvider, null, createElement(MemoryRouter, null, createElement(Guard)))));
};

beforeEach(() => {
  mocks.onboardingRetry.mockReset();
  mocks.healthRetry.mockReset();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("Guard's retry screen", () => {
  it("has one Retry and no health banner, even when the API is unreachable", () => {
    mocks.problem = "offline";
    show();
    expect(container.querySelectorAll("button")).toHaveLength(1);
    expect(container.querySelector('[role="status"]')).toBeNull();
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
  });

  it("repeats both the onboarding read and the health check", () => {
    mocks.problem = "error";
    show();
    act(() => container.querySelector("button")!.click());
    expect(mocks.onboardingRetry).toHaveBeenCalledTimes(1);
    expect(mocks.healthRetry).toHaveBeenCalledTimes(1);
  });

  it("has no button when the sign-in ended", () => {
    mocks.problem = "not-signed-in";
    show();
    expect(container.querySelector("button")).toBeNull();
  });
});
