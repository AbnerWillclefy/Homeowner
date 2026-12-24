import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../../domains/auth/hooks/useAuth";
import { clearStartChoice } from "../../domains/startchoice/logic/pendingStartChoice";
import { browserRemindersDeps } from "../../domains/push/logic/browserDeps";
import { releaseOnSignOut } from "../../domains/push/logic/reminders";
import { boot } from "../logic/boot";
import { useUndoFlush } from "../../shared/undo/useUndoable";
import { nextCacheClear } from "../logic/cacheClear";

type Auth = ReturnType<typeof useAuth>;

interface AuthValue extends Auth {
  /** The person chose to sign out, so the sign-in screen must not remember where they were. */
  signedOutOnPurpose: boolean;
}

const AuthContext = createContext<AuthValue | null>(null);

/** One auth state for the whole app, shared by the guard, the auth screens and the Me tab. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const [signedOutOnPurpose, setOnPurpose] = useState(false);
  const { signOut: rawSignOut } = auth;
  const flushUndo = useUndoFlush();
  const signOut = useCallback(() => {
    setOnPurpose(true);
    // Both need the session: a held undoable write (ADR 0029), and taking this device off the User's reminders.
    void Promise.all([flushUndo(), releaseOnSignOut(browserRemindersDeps())]).finally(rawSignOut);
  }, [rawSignOut, flushUndo]);

  // Nothing a Resident saw may show to the next person on this phone. This also catches a sign-out the API
  // client forces after a surviving 401, which only clears the session.
  const hadSession = useRef(false);
  useEffect(() => {
    const step = nextCacheClear(hadSession.current, auth.state.kind);
    hadSession.current = step.hadSession;
    if (step.clear) {
      queryClient.clear();
      boot.clear();
      clearStartChoice();
    }
  }, [auth.state.kind, queryClient]);

  // A later session expiry is not on purpose.
  useEffect(() => {
    if (auth.state.kind === "signed-in") setOnPurpose(false);
  }, [auth.state.kind]);

  const value = useMemo(() => ({ ...auth, signOut, signedOutOnPurpose }), [auth, signOut, signedOutOnPurpose]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAppAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (value === null) throw new Error("useAppAuth needs AuthProvider");
  return value;
}
