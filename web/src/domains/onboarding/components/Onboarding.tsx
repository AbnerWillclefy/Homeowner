import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { stepPath } from "../../../app/logic/routes";
import { getOnboarding, type OnboardingPosition } from "../api/api";
import type { OnboardingScreen } from "../logic/screens";
import { useSession } from "../../../app/components/SessionProvider";
import type { Home } from "../../home/api/api";
import { homeJoined } from "../../home/api/queries";
import { useHome, useHomeCreated } from "../../home/hooks/useHome";
import { formatAllocationTime } from "../../home/logic/allocationTimes";
import { SAVE_FAILURE_KEY } from "../../home/logic/failureMessages";
import type { RecoveredNotice } from "../../home/logic/recovered";
import { useI18n, type MessageKey } from "../../../shared/i18n";
import { useToast } from "../../../shared/ui/useToast";
import { useInvite } from "../../invite/components/PendingInviteProvider";
import { PreferenceChips } from "../../profile/components/PreferenceChips";
import { ProfileStatus, RestrictionChecks } from "../../profile/components/ProfileSections";
import { useProfile, type ProfileState } from "../../profile/hooks/useProfile";
import { EnableReminders } from "../../push/components/EnableReminders";
import { InstallCard } from "../../push/components/InstallCard";
import { Button } from "@homeowner/bedrock";
import { baselineMissingKey } from "../logic/baselineMissing";
import { OnboardingLayout } from "./OnboardingLayout";
import { effectiveStep, progress } from "../logic/steps";
import type { OnboardingProblem } from "../logic/onboardingState";
import { useOnboardHome } from "../hooks/useOnboardHome";
import { useWalk } from "../hooks/useWalk";
import { restrictionsActionKey } from "../logic/restrictionsAction";
import { BaselineStep } from "./BaselineStep";
import { OnboardHomeFields } from "./OnboardHomeFields";

interface Props {
  /** The step the server says to show. */
  position: OnboardingPosition;
  onPosition(position: OnboardingPosition): void;
}

const HEADING_KEY: Record<OnboardingScreen, MessageKey> = {
  finish: "onboarding.reminders.heading",
  baseline: "onboarding.baseline.heading",
  restrictions: "onboarding.restrictions.heading",
  preferences: "onboarding.preferences.heading",
  home: "onboarding.home.heading",
};

const SUBTITLE_KEY: Record<Exclude<OnboardingScreen, "finish">, MessageKey> = {
  baseline: "onboarding.baseline.subtitle",
  restrictions: "onboarding.restrictions.subtitle",
  preferences: "onboarding.preferences.subtitle",
  home: "onboarding.home.subtitle",
};

const NAME_KEY: Record<OnboardingScreen, MessageKey> = {
  finish: "onboarding.name.finish",
  baseline: "onboarding.name.baseline",
  restrictions: "onboarding.name.restrictions",
  preferences: "onboarding.name.preferences",
  home: "onboarding.name.home",
};

const ADVANCE_FAILED_KEY: Record<OnboardingProblem, MessageKey> = {
  offline: "onboarding.advance.offline",
  error: "onboarding.advance.error",
  "not-signed-in": "onboarding.advance.notSignedIn",
};

const JOIN_FAILED_KEY: Record<OnboardingProblem, MessageKey> = {
  offline: "onboarding.home.join.offline",
  error: "onboarding.home.join.error",
  "not-signed-in": "onboarding.advance.notSignedIn",
};

type ProfileReady = Extract<ProfileState, { kind: "ready" }>;

interface NextSpec {
  label: MessageKey;
  onClick(): void;
  primary?: boolean;
  disabled?: boolean;
}

/** What a screen shows: its body, the foot (the Next button, or its own buttons), and whether the Resident may skip it. */
interface StepView {
  body: ReactNode;
  next?: NextSpec;
  /** The foot's own buttons, for a screen whose primary is not a plain Next. */
  foot?: ReactNode;
  skippable?: boolean;
}

/**
 * The walk a new User takes instead of the dashboard: five screens, the Home (not for a joiner), Baseline,
 * Restrictions, Preferences, then one that installs (iOS in a tab only) and asks for reminders. Each is a heading and its fields. It shares the session's one push hook
 * (so the launch re-subscribe runs once) and owns the one profile hook of the flow, so the profile lists are fetched once.
 */
export function Onboarding({ position, onPosition }: Props) {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const setCreatedHome = useHomeCreated();
  const { push, steps, onHomeFinished, recordJoin } = useSession();
  const queryClient = useQueryClient();
  const invite = useInvite();
  const toast = useToast();
  const profile = useProfile();
  // The Home's recovered notice waits here until the walk ends.
  const pendingNotice = useRef<RecoveredNotice | null>(null);
  const moveTo = (next: OnboardingPosition) => {
    onPosition(next);
    if (next === "done") onHomeFinished(pendingNotice.current);
  };
  const walk = useWalk(position, steps, moveTo);
  const home = useHome();
  const homeForm = useOnboardHome({
    onSaved: (created) => void finishHome(created, null),
    onRecovered: (found) => void finishHome(found, "plain"),
    // As the Shell's `finishJoin`: a join is recorded (or already-here said), then what was cached without this Home is read again.
    onJoined: (outcome) => {
      if (outcome === "already-here") {
        invite.clear();
        toast.show({ messageKey: "invite.alreadyHere", tone: "success" });
      } else recordJoin(outcome);
      void homeJoined(queryClient);
    },
  });
  // Continue was tapped with days missing. Which days are is read from the Profile, so the message leaves by itself.
  const [baselineRefused, setBaselineRefused] = useState(false);

  const headingRef = useRef<HTMLHeadingElement>(null);
  const arrived = useRef(false);
  const { current } = walk;
  // Each step replaces the last, so move the reader to the new heading (not on the very first render).
  useEffect(() => {
    if (arrived.current) headingRef.current?.focus();
    arrived.current = true;
    setBaselineRefused(false);
  }, [current]);

  if (current === "done") return null;

  const { step, total } = progress(steps, current);
  const saving = walk.advance.kind === "saving" || homeForm.pending;
  const ready = profile.state.kind === "ready";
  const missingKey = profile.state.kind === "ready" ? baselineMissingKey(profile.state.profile.baseline) : null;

  const goNext = () => void walk.next();

  // The Home goes into the cache before the walk moves on: the launch reads cached "none" for it and for everything
  // under it, and the Shell would show that on mount (ADR 0016). The walk advances even if the cache update fails.
  // The notice waits for the end of the walk, so the start choice does not show mid-onboarding.
  async function finishHome(home: Home, notice: RecoveredNotice | null) {
    try {
      await setCreatedHome(home);
    } finally {
      pendingNotice.current = notice;
      // The server keeps progress that is further on than `home` (POST /home is monotonic): take its position, and
      // guess the next step only when it cannot be read.
      const result = await getOnboarding();
      const stored: OnboardingPosition = result.kind === "ok" ? result.step : "baseline";
      const after = effectiveStep(steps, stored);
      moveTo(stored);
      // Same tick as the position, like the walk's Next: the guard must see both together. Replaced, so the device's
      // Back never lands on the Home step again.
      if (after !== "done") navigate(stepPath(after), { replace: true });
    }
  }

  function nextFromBaseline() {
    if (missingKey !== null) return setBaselineRefused(true);
    void walk.next();
  }

  // A step that edits the Profile: its status line, its fields once loaded, and Next held back until ready.
  function profileStep(fields: (loaded: ProfileReady) => ReactNode, onNext: () => void = goNext): StepView {
    return {
      body: (
        <>
          {profile.state.kind === "loading" && <p role="status" className="my-2">{t("profile.loading")}</p>}
          <ProfileStatus state={profile.state} retry={profile.retry} />
          {profile.state.kind === "ready" && fields(profile.state)}
        </>
      ),
      next: { label: "onboarding.next", primary: true, disabled: !ready, onClick: onNext },
    };
  }

  // Install and reminders are one screen, so the one PUT {"step":"reminders"} moves past both.
  function finishStep(): StepView {
    const { availability, reminders } = push;
    const notNow = <NextButton label="onboarding.reminders.notNow" onClick={goNext} saving={saving} />;
    if (availability.kind === "unsupported") {
      return {
        body: <p className="my-0">{t("onboarding.reminders.unsupported")}</p>,
        next: { label: "onboarding.reminders.continue", primary: true, onClick: goNext },
        skippable: true,
      };
    }
    // Permission is asked only from the enable tap, never on mount. In a Safari tab it cannot be asked, so the button waits for the install.
    if (availability.kind === "needs-install") {
      return {
        body: <InstallCard noteId="install-note" />,
        foot: (
          <>
            <EnableReminders reminders={reminders} onEnable={push.enable} disabled describedBy="install-note" />
            {notNow}
          </>
        ),
        skippable: true,
      };
    }
    // Blocked: no button could turn them on, so Continue is the way out.
    if (push.blocked || reminders.kind === "on") {
      return {
        body: <p role="status" className="my-0">{t(push.blocked ? "reminders.problem.denied" : "reminders.on")}</p>,
        next: { label: "onboarding.reminders.continue", primary: true, onClick: goNext },
        skippable: true,
      };
    }
    return {
      body: null,
      foot: (
        <>
          <EnableReminders reminders={reminders} onEnable={push.enable} />
          {notNow}
        </>
      ),
      skippable: true,
    };
  }

  const views: Record<OnboardingScreen, () => StepView> = {
    finish: finishStep,

    baseline: () =>
      profileStep(
        (loaded) => <BaselineStep baseline={loaded.profile.baseline} onPickAll={profile.setBaselineAll} onSaveDay={profile.setBaseline} />,
        nextFromBaseline,
      ),

    restrictions: () => ({
      ...profileStep((loaded) => (
        <RestrictionChecks restrictions={loaded.profile.restrictions} demands={loaded.demands} onChange={profile.setRestricted} />
      )),
      next: {
        label: restrictionsActionKey(profile.state.kind === "ready" ? profile.state.profile.restrictions.length : 0),
        primary: true,
        disabled: !ready,
        onClick: goNext,
      },
    }),

    preferences: () => ({
      ...profileStep((loaded) => (
        <PreferenceChips profile={loaded.profile} categories={loaded.categories} onChange={profile.setPreference} />
      )),
      skippable: true,
    }),

    // POST /home completes this step on the server, so there is no walk step to report.
    home: () => ({
      body: <OnboardHomeFields form={homeForm} />,
      next: { label: "onboarding.next", primary: true, onClick: homeForm.submit },
    }),
  };

  const { body, next, foot, skippable } = views[current]();

  const failed = walk.advance.kind === "failed" ? walk.advance : null;
  const homeFailed = current === "home" ? homeForm.failed : null;
  const homeFailureKey = homeForm.mode === "join" ? JOIN_FAILED_KEY : SAVE_FAILURE_KEY;
  const daysRefused = current === "baseline" && baselineRefused && missingKey !== null;
  const failure = homeFailed
    ? { message: t(homeFailureKey[homeFailed]), onRetry: homeForm.submit }
    : // One alert at a time: a day cleared after a failed report leaves only the days message.
      failed && !daysRefused
      ? { message: t(ADVANCE_FAILED_KEY[failed.problem]), onRetry: next?.onClick ?? goNext }
      : undefined;
  const homeTime = home.state.kind === "ready" ? formatAllocationTime(home.state.home.allocationTime, locale) : null;
  const subtitle =
    current === "finish"
      ? homeTime === null
        ? t("onboarding.reminders.subtitle")
        : t("onboarding.reminders.subtitleAt", { time: homeTime })
      : t(SUBTITLE_KEY[current]);

  return (
    <OnboardingLayout
      step={step}
      total={total}
      heading={t(HEADING_KEY[current])}
      subtitle={subtitle}
      bar={current !== "home"}
      stepName={t(NAME_KEY[current])}
      headingRef={headingRef}
      onBack={walk.canGoBack ? walk.back : undefined}
      onSkip={skippable ? goNext : undefined}
      disabled={saving}
      failure={failure}
      actions={
        <>
          {daysRefused && (
            <p role="alert" className="my-0 text-danger">
              {t(missingKey)}
            </p>
          )}
          {foot ?? (next && <NextButton {...next} saving={saving} />)}
        </>
      }
    >
      {body}
    </OnboardingLayout>
  );
}

function NextButton({
  label,
  saving,
  onClick,
  primary = false,
  disabled = false,
}: NextSpec & { saving: boolean }) {
  const { t } = useI18n();
  return (
    <Button
      variant={primary ? "primary" : "ghost"}
      size="lg"
      className="w-full"
      disabled={disabled}
      loading={saving}
      onClick={onClick}
    >
      {t(label)}
    </Button>
  );
}
