import { useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { signIn as cognitoSignIn, type CognitoFailure } from "./cognito";
import { emailOfToken } from "./tokenEmail";
import { browserSession, type SessionStore } from "../api/client";

export interface Auth {
  signedIn: boolean;
  /** The signed-in User's email, for "Conectado como"; null when signed out or the token has none. */
  email: string | null;
  /** Resolves to null on success, or why it failed. */
  signIn(email: string, password: string): Promise<CognitoFailure | null>;
  /** Clears the tokens and the query cache; the app then shows the sign-in screen. */
  signOut(): void;
}

export const AuthContext = createContext<Auth | null>(null);

export function useAuth(): Auth {
  const auth = useContext(AuthContext);
  if (auth === null) throw new Error("useAuth needs an AuthProvider");
  return auth;
}

export function AuthProvider({ children, session = browserSession }: { children: ReactNode; session?: SessionStore }) {
  const queryClient = useQueryClient();
  const current = useSyncExternalStore(session.subscribe, session.load);
  // The session also ends from inside the API client (a refused refresh); the cache must not outlive it.
  useEffect(() => {
    if (current === null) queryClient.clear();
  }, [current, queryClient]);
  const signedIn = current !== null;
  const email = current === null ? null : emailOfToken(current.idToken);
  // Keyed on signedIn, not the session object: a token refresh must not re-render every useAuth consumer.
  const value = useMemo<Auth>(
    () => ({
      signedIn,
      email,
      async signIn(email, password) {
        const result = await cognitoSignIn(email, password);
        if (result.kind !== "ok") return result;
        session.save({
          idToken: result.tokens.idToken,
          refreshToken: result.tokens.refreshToken,
          expiresAt: Date.now() + result.tokens.expiresInSeconds * 1000,
        });
        return null;
      },
      signOut() {
        session.clear();
      },
    }),
    [signedIn, email, session],
  );
  return <AuthContext value={value}>{children}</AuthContext>;
}
