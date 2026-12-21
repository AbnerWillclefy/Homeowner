import { createContext, useContext, type ReactNode } from "react";
import { usePendingInvite } from "../hooks/usePendingInvite";

type PendingInvite = ReturnType<typeof usePendingInvite>;

const PendingInviteContext = createContext<PendingInvite | null>(null);

/**
 * Holds the Invite token for the whole app. It must render ABOVE the router: capturing the token strips the
 * `#invite=` fragment from the address with history.replaceState, and the router reads the location on its first
 * render, so at launch the strip has to happen before that. A link opened while the app runs is stripped on
 * `hashchange`, after the router heard it; nothing reads the router's hash, and the token never goes into a query string.
 */
export function PendingInviteProvider({ children }: { children: ReactNode }) {
  const invite = usePendingInvite();
  return <PendingInviteContext.Provider value={invite}>{children}</PendingInviteContext.Provider>;
}

export function useInvite(): PendingInvite {
  const value = useContext(PendingInviteContext);
  if (value === null) throw new Error("useInvite needs PendingInviteProvider");
  return value;
}
