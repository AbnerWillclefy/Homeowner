import { useSession } from "./SessionProvider";
import { LazyPage } from "./LazyPage";
import { OnboardingFallback, OnboardingFrame } from "./lazyFallbacks";
import { lazyNamed } from "../lazyWithReload";
import { RatingPage } from "./RatingPage";

const Onboarding = lazyNamed(() => import("../../domains/onboarding/components/Onboarding"), "Onboarding");

/**
 * Onboarding at /welcome/<step>: full screen, no nav and no page chrome. While a join's rating is pending it shows
 * that page instead. The guard has already put the person on
 * a valid step. The layout inside Onboarding carries the health banner and the Settings (appearance and language).
 * Its code loads on demand, so a Resident who has finished onboarding never downloads it.
 */
export function WelcomeLayout() {
  const { onboarding, after } = useSession();
  const state = onboarding.state;
  if (state.kind !== "ready") return null;
  // A joiner rates the Home's heaviest Chores before the walk goes on (OnboardHome, InviteRating, OnboardBaseline).
  if (after === "rating") return <RatingPage />;
  return (
    <LazyPage message="onboarding.loading" skeleton={<OnboardingFallback />} frame={OnboardingFrame}>
      <Onboarding position={state.position} onPosition={onboarding.setPosition} />
    </LazyPage>
  );
}
