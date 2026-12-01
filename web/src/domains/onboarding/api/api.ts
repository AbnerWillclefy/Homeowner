import type { AxiosRequestConfig } from "axios";
import { authedRequest } from "../../auth/api/client";

/** The ids are stored on the server, so they are permanent. Order matters: this is the server's walk. The app shows five screens over it (`install` and `reminders` share the last), see `logic/screens.ts`. */
/** @internal used only by tests or e2e/ */
export const ONBOARDING_STEPS = ["home", "baseline", "restrictions", "preferences", "install", "reminders"] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

/** The step to show, or `done`. */
export type OnboardingPosition = OnboardingStep | "done";

/** The steps the client reports as completed or skipped. `home` is completed by creating the Home. */
export type ReportableStep = Exclude<OnboardingStep, "home">;

export type OnboardingResult =
  /** `joined`: the User's current Home came with an Invite (so there is no Home screen to walk). */
  | { kind: "ok"; step: OnboardingPosition; joined: boolean }
  | { kind: "not-signed-in" }
  /** The API could not be reached. */
  | { kind: "offline" }
  | { kind: "error" };

function isPosition(value: unknown): value is OnboardingPosition {
  return value === "done" || (ONBOARDING_STEPS as readonly unknown[]).includes(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

async function call(init?: AxiosRequestConfig): Promise<OnboardingResult> {
  try {
    const result = await authedRequest({ ...init, url: "/me/onboarding" });
    if (result.kind === "not-signed-in") return result;
    if (result.response.status !== 200) return { kind: "error" };
    const body: unknown = result.response.data;
    return isRecord(body) && isPosition(body.step) && typeof body.joined === "boolean" ? { kind: "ok", step: body.step, joined: body.joined } : { kind: "error" };
  } catch {
    return { kind: "offline" };
  }
}

/** Where the signed-in User is in onboarding: the step to show next. */
export const getOnboarding = (): Promise<OnboardingResult> => call();

/** Records a step as completed or skipped. Never moves progress backwards; returns the step to show next. */
export const putOnboardingStep = (step: ReportableStep): Promise<OnboardingResult> =>
  call({ method: "PUT", data: { step } });
