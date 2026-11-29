import type { ReactNode } from "react";
import { MeHeaderSkeleton } from "../../domains/profile/components/MeHeaderSkeleton";
import { ProfileSkeleton } from "../../domains/profile/components/ProfileSkeleton";
import { CompletionDaysSkeleton, ResidentPageSkeleton } from "../../domains/residents/components/ResidentPageSkeleton";
import { useI18n } from "../../shared/i18n";
import { SkeletonBar, SkeletonPill } from "../../shared/ui/Skeleton";
import { SkeletonHeader } from "../../shared/ui/SkeletonHeader";
import { BackLink } from "../../shared/ui/BackLink";
import { HOME_PATH, ME_PATH } from "../logic/routes";

// What shows while a screen without a skeleton of its own loads. They live here, in the main bundle, so they are
// there before the screen's chunk is.

/** Me: the person's row, then the profile rows. */
export function MeFallback() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-4 pt-6 pb-6">
      <MeHeaderSkeleton showBars />
      <ProfileSkeleton />
    </div>
  );
}

/** A Resident's page: the back link, then the page's skeleton. ResidentRoute shows the same pair once loaded, so nothing jumps. */
export function ResidentFallback() {
  const { t } = useI18n();
  return (
    <div className="pb-6">
      <BackLink to={HOME_PATH} label={t("resident.back")} />
      <ResidentPageSkeleton />
    </div>
  );
}

/** Minhas conclusões: the back link, the title with its line, and the day groups. */
export function MeCompletionsFallback() {
  const { t } = useI18n();
  return (
    <div>
      <BackLink to={ME_PATH} label={t("nav.me")} />
      <SkeletonHeader />
      <div className="pt-2 pb-6">
        <CompletionDaysSkeleton />
      </div>
    </div>
  );
}

/** The edit screen: the Back link, the title, the picture with its button and the name field, at roughly the loaded sizes. */
export function MeEditFallback() {
  const { t } = useI18n();
  return (
    <div aria-hidden="true" className="flex flex-col gap-6 pb-8">
      <div>
        <BackLink to={ME_PATH} label={t("me.edit.back")} />
        <SkeletonHeader withLine={false} />
      </div>
      <div className="flex items-center gap-4">
        <span className="block size-18 shrink-0 rounded-pill bg-muted/20 motion-safe:animate-pulse" />
        <SkeletonPill className="w-40" />
      </div>
      <SkeletonBar className="h-5 w-16" />
      <SkeletonPill className="w-full" />
    </div>
  );
}

/** Onboarding's gradient frame, the one the screen draws, so nothing jumps when the step arrives. */
export function OnboardingFrame({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-linear-to-b from-welcome-from to-welcome-to pt-[env(safe-area-inset-top)] text-text">
      <div className="onboarding-x mx-auto w-full max-w-lg pt-6">{children}</div>
    </div>
  );
}

/** The plain loading line the Guard also shows while onboarding loads. The page status says it aloud, so this is hidden from screen readers. */
export function OnboardingFallback() {
  const { t } = useI18n();
  return (
    <p aria-hidden="true" className="my-0 text-muted">
      {t("onboarding.loading")}
    </p>
  );
}
