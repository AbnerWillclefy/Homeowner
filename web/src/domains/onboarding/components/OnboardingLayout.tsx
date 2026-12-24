import { ChevronLeft, LogOut } from "lucide-react";
import type { ReactNode, RefObject } from "react";
import { useAppAuth } from "../../../app/components/AuthProvider";
import { HealthBanner } from "../../../app/components/HealthBanner";
import { useI18n } from "../../../shared/i18n";
import { Button, StepIndicator } from "@homeowner/bedrock";

interface Props {
  /** This screen's place in the walk, shown as Bedrock's "Step n of m" and a row of segments. */
  step: number;
  total: number;
  /** The step's short name, shown at the end of the indicator's text row. */
  stepName: string;
  /** The step's question: the page heading, focused on step change. */
  heading: string;
  headingRef: RefObject<HTMLHeadingElement | null>;
  /** A muted line under the question saying what the answer does. */
  subtitle: string;
  /** False on the first screen, which has no Back or Skip: the indicator then starts 24px from the top. */
  bar?: boolean;
  /** Back in the top bar; absent where the step does not allow going back. */
  onBack?: () => void;
  /** Top-bar Skip, on the screens the Resident may leave unanswered; its label says it is optional. */
  onSkip?: () => void;
  /** The step's fields or action. */
  children: ReactNode;
  /** A failure message with its Try again action, at the top of the action area so it is never off screen. */
  failure?: { message: string; onRetry: () => void };
  /** The continue and skip buttons of the bottom action area, under any failure. */
  actions?: ReactNode;
  disabled?: boolean;
}

/**
 * Full-bleed onboarding screen on the flat page colour, no nav. A 48px top bar with Back and, where optional, Skip (kept
 * on every step but the first, so the indicator does not jump), then the step indicator, the question with its subtitle, a
 * scrolling body, and an action area stuck to the bottom so the buttons and any failure stay on screen at the largest
 * text size.
 * Language and appearance follow what the app already resolved; they are changed in Me.
 * Every foot has "Entrar com outra conta": the guard keeps sign-in out of reach during the walk, so signing out is the
 * only way to it. It works offline, since signing out is local.
 */
export function OnboardingLayout({
  step,
  total,
  stepName,
  heading,
  headingRef,
  subtitle,
  bar = true,
  onBack,
  onSkip,
  children,
  failure,
  actions,
  disabled = false,
}: Props) {
  const { t } = useI18n();
  const auth = useAppAuth();
  const email = auth.state.kind === "signed-in" ? auth.state.email : null;
  return (
    <div className="flex min-h-dvh flex-col bg-bg pt-[env(safe-area-inset-top)] text-text">
      <div className="onboarding-x mx-auto w-full max-w-lg">
        <HealthBanner />
      </div>
      <main
        tabIndex={-1}
        className="mx-auto flex w-full max-w-lg flex-1 flex-col focus:outline-none"
        aria-labelledby="onboarding-heading"
      >
        {bar && (
          <div className="onboarding-x flex min-h-12 items-center justify-between gap-2 pt-2">
            {onBack ? (
              <button
                type="button"
                disabled={disabled}
                onClick={onBack}
                className="body -ms-1 inline-flex h-12 cursor-pointer items-center gap-1 border-0 bg-transparent pe-2 font-medium text-text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-(--opacity-disabled)"
              >
                <ChevronLeft aria-hidden="true" size={20} className="shrink-0" />
                {t("onboarding.back")}
              </button>
            ) : (
              <span aria-hidden="true" />
            )}
            {onSkip && (
              <Button variant="ghost" size="lg" disabled={disabled} onClick={onSkip}>
                {t("onboarding.skip")}
              </Button>
            )}
          </div>
        )}

        <div className={`onboarding-x flex flex-1 flex-col gap-6 pb-4 ${bar ? "pt-2" : "pt-6"}`}>
          <StepIndicator
            label={t("onboarding.progress", { step, total })}
            current={step}
            total={total}
            name={stepName}
          />
          <div className="flex flex-col gap-1">
            <h1 id="onboarding-heading" ref={headingRef} tabIndex={-1} className="page-title my-0 text-balance focus:outline-none">
              {heading}
            </h1>
            <p className="body my-0 text-text-muted">{subtitle}</p>
          </div>
          {children}
        </div>

        <div data-slot="onboarding-foot" className="sticky bottom-0 bg-bg before:pointer-events-none before:absolute before:inset-x-0 before:-top-6 before:h-6 before:bg-linear-to-b before:from-transparent before:to-bg before:content-['']">
          {/* Capped so that at large text a failure does not make the stuck foot cover the whole step. */}
          <div className="onboarding-x flex max-h-[75dvh] flex-col gap-2 overflow-y-auto pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            {failure && (
              <div role="alert" className="flex flex-col items-center gap-2 text-center">
                <p className="my-0 text-danger">{failure.message}</p>
                <Button variant="secondary" size="lg" disabled={disabled} onClick={failure.onRetry}>
                  {t("onboarding.retry")}
                </Button>
              </div>
            )}
            {actions}
            <div className="flex flex-col gap-1">
              <p className="caption my-0 truncate text-center text-text-muted">
                {t("me.account.signedInAs")} {email ?? t("signedIn.emailFallback")}
              </p>
              <Button variant="ghost" size="lg" icon={LogOut} className="w-full" disabled={disabled} onClick={auth.signOut}>
                {t("onboarding.otherAccount")}
              </Button>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
