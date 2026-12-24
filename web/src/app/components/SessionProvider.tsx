import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { browserSession } from "../../domains/auth/logic/browserSession";
import { subFromIdToken } from "../../domains/auth/logic/session";
import type { RecoveredNotice } from "../../domains/home/logic/recovered";
import { useInvite } from "../../domains/invite/components/PendingInviteProvider";
import { stepsFor } from "../../domains/onboarding/logic/steps";
import { useOnboarding } from "../../domains/onboarding/hooks/useOnboarding";
import { usePush } from "../../domains/push/hooks/usePush";
import {
  newStartChoice,
  readStartChoice,
  writeStartChoice,
  type PendingStartChoice,
} from "../../domains/startchoice/logic/pendingStartChoice";
import { FirstLoadSettledContext } from "../../shared/ui/FirstLoadSettledContext";
import type { FlowNotice } from "../logic/dialogToShow";

type Onboarding = ReturnType<typeof useOnboarding>;
type Push = ReturnType<typeof usePush>;

interface Session {
  onboarding: Onboarding;
  /** The one push hook: shared by onboarding, the Me tab and the launch re-subscribe (which runs once the first page load settles). */
  push: Push;
  /** The onboarding screens this User walks (no Home screen for a joiner). */
  steps: ReturnType<typeof stepsFor>;
  /** What to show right after an Invite is dealt with. */
  after: FlowNotice | null;
  /** The start choice not answered yet, kept on the device. */
  startChoice: PendingStartChoice | null;
  setStartChoice(choice: PendingStartChoice | null): void;
  recovered: RecoveredNotice | "no";
  setRecovered(recovered: RecoveredNotice | "no"): void;
  /** The Home this session's Resident just left, for the line on the no-Home screen. Memory only: a reload shows no line. */
  leftHome: { name: string } | null;
  setLeftHome(left: { name: string } | null): void;
  /** State only: drops the pending Invite and notes what to show next. The Shell finishes the join. */
  recordJoin(): void;
  closeRating(): void;
  decide(): void;
  /** The onboarding walk ended; `notice` is what the Home step recovered, if anything. */
  onHomeFinished(notice: RecoveredNotice | null): void;
}

const SessionContext = createContext<Session | null>(null);

/**
 * State that belongs to a signed-in person and must survive moving between routes (for example from
 * /welcome/home to Today), so it lives above them. Mounted only while signed in: nothing here calls a protected
 * route when signed out, and signing out unmounts it so nothing leaks to the next person on the device.
 * The Home itself is NOT here: it loads inside the Shell, so it is fresh when onboarding ends.
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const onboarding = useOnboarding();
  const push = usePush();
  const invite = useInvite();
  // A joiner is a User whose Home came with an Invite: `joined` of the first ready onboarding answer, or a join in
  // this session. Creating the Home half-way through never changes the count.
  const [firstJoined, setFirstJoined] = useState<boolean | null>(null);
  if (firstJoined === null && onboarding.state.kind === "ready") setFirstJoined(onboarding.state.joined);
  const [joined, setJoined] = useState(false);
  const joiner = joined || firstJoined === true;
  const steps = useMemo(() => stepsFor(joiner), [joiner]);
  const [after, setAfter] = useState<FlowNotice | null>(null);
  const [user] = useState(() => subFromIdToken(browserSession.load()?.idToken ?? ""));
  const [startChoice, setStartChoice] = useState(() => readStartChoice(user));
  useEffect(() => writeStartChoice(startChoice), [startChoice]);
  const [recovered, setRecovered] = useState<RecoveredNotice | "no">("no");
  const [leftHome, setLeft] = useState<{ name: string } | null>(null);
  const { clear: clearInvite } = invite;
  const dueStartChoice = useCallback(() => setStartChoice(user === null ? null : newStartChoice(user)), [user]);
  const setLeftHome = useCallback((left: { name: string } | null) => {
    setLeft(left);
    if (left) setStartChoice(null);
  }, []);

  const recordJoin = useCallback(() => {
    clearInvite();
    setJoined(true);
    setLeft(null);
    setAfter("rating");
    // Due already, so a reload on the rating page does not lose it.
    dueStartChoice();
  }, [clearInvite, dueStartChoice]);
  const closeRating = useCallback(() => setAfter(null), []);
  const decide = useCallback(() => setStartChoice(null), []);
  const onHomeFinished = useCallback((notice: RecoveredNotice | null) => {
    setRecovered(notice ?? "no");
    dueStartChoice();
  }, [dueStartChoice]);

  const value = useMemo<Session>(
    () => ({ onboarding, push, steps, after, startChoice, setStartChoice, recovered, setRecovered, leftHome, setLeftHome, recordJoin, closeRating, decide, onHomeFinished }),
    [onboarding, push, steps, after, startChoice, recovered, leftHome, setLeftHome, recordJoin, closeRating, decide, onHomeFinished],
  );
  return (
    <SessionContext.Provider value={value}>
      <FirstLoadSettledContext value={push.markPageSettled}>{children}</FirstLoadSettledContext>
    </SessionContext.Provider>
  );
}

export function useSession(): Session {
  const value = useContext(SessionContext);
  if (value === null) throw new Error("useSession needs SessionProvider");
  return value;
}

/** For the guard, which runs signed out too. */
export function useOptionalSession(): Session | null {
  return useContext(SessionContext);
}
