import { useCallback, useEffect, useState } from "react";
import { captureInvite, clearPendingInvite, inviteTokenFromHash, storePendingInvite } from "../logic/pendingInvite";

/**
 * The Invite token this launch arrived with (or an earlier launch left behind), or one from a link opened while the
 * app runs, which only changes the fragment. `clear` forgets it for good: after a join, or when the Invite turned out
 * to be unusable. `set` keeps one the person pasted.
 */
export function usePendingInvite() {
  const [token, setToken] = useState<string | null>(() => captureInvite());
  useEffect(() => {
    const onHashChange = () => {
      // Only for a token: `captureInvite` falls back to the stored one, which would drop a session-only token.
      if (inviteTokenFromHash(window.location.hash) !== null) setToken(captureInvite());
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);
  const clear = useCallback(() => {
    clearPendingInvite();
    setToken(null);
  }, []);
  const set = useCallback((next: string) => {
    storePendingInvite(next);
    setToken(next);
  }, []);
  return { token, clear, set };
}
