import { lazyNamed } from "../lazyWithReload";
import { LazyPage } from "./LazyPage";
import { OnboardingFallback, OnboardingFrame } from "./lazyFallbacks";
import { useSession } from "./SessionProvider";

const RatingStep = lazyNamed(() => import("../../domains/invite/components/RatingStep"), "RatingStep");

/**
 * The rating step after a join, as a full page: the Shell draws it in place of the tab and the nav, and the welcome
 * layout in place of the onboarding step, while `session.after` is "rating". Its code loads on demand.
 */
export function RatingPage() {
  const { closeRating } = useSession();
  return (
    <LazyPage message="invite.rating.loading" skeleton={<OnboardingFallback />} frame={OnboardingFrame}>
      <RatingStep onClose={closeRating} />
    </LazyPage>
  );
}
