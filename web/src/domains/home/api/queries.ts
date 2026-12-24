import { queryOptions, type QueryClient } from "@tanstack/react-query";
import { toQueryData } from "../../../shared/query/ApiFailure";
import { refetchUnlessSucceeded } from "../../../shared/query/queryClient";
import { onboardingKey } from "../../onboarding/api/queries";
import { getHome, type Home } from "./api";

/** `GET /home`. Home-scoped children go under it, so one partial key reaches them all (ADR 0013). */
export const homeKey = ["home"] as const;

/** The caller's Home, or null when they have none. The queryFn throws an `ApiFailure` on a failed call. */
export const homeQuery = queryOptions({
  queryKey: homeKey,
  queryFn: async (): Promise<Home | null> => toQueryData(await getHome())?.home ?? null,
  refetchOnMount: refetchUnlessSucceeded,
});

const inHomeScope = (key: readonly unknown[]) => key[0] === homeKey[0] && key.length > 1;

/**
 * Cancels and removes every query under the Home (the Day Plan, Chores, Residents, ...) and keeps `["home"]`
 * itself. Called when the Home changes hands: whatever was cached belongs to another Home, and it is removed
 * rather than marked stale so the new Home never shows the old one's data while it loads.
 */
/** @internal used only by tests or e2e/ */
export async function forgetHomeScope(client: QueryClient): Promise<void> {
  await client.cancelQueries({ predicate: (query) => inHomeScope(query.queryKey) });
  client.removeQueries({ predicate: (query) => inHomeScope(query.queryKey) });
}

/**
 * The caller created (or recovered) their Home. The launch reads cached "none" for the Day Plan
 * and the rest while they had no Home, and a success is not read again on mount (ADR 0016), so those answers are
 * forgotten before the new Home is shown. The read of the Home itself is cancelled first so an older answer
 * cannot bring the null back.
 */
export async function homeCreated(client: QueryClient, home: Home): Promise<void> {
  await client.cancelQueries({ queryKey: homeKey, exact: true });
  await forgetHomeScope(client);
  client.setQueryData(homeKey, home);
}

/**
 * The caller left their Home: forget its data, then show the create form (no Home). The read of the Home itself
 * is cancelled first, so an older answer cannot bring the old Home back over the null.
 */
export async function homeLeft(client: QueryClient): Promise<void> {
  await client.cancelQueries({ queryKey: homeKey, exact: true });
  await forgetHomeScope(client);
  client.setQueryData(homeKey, null);
}

/**
 * A write was refused because the Home on screen is no longer the caller's (they moved on another device): forget
 * it and everything under it, and read again. Resolves once the Home has been read.
 */
export async function homeMoved(client: QueryClient): Promise<void> {
  await client.resetQueries({ queryKey: homeKey });
}

/**
 * The caller joined a Home: reset the Home and everything under it, so nothing of the old one is shown while the new
 * one is read. A reset empties each query and reads again the ones a screen is showing; `invalidateQueries` would keep
 * the old data on screen, and `removeQueries` would leave those observers with nothing to make them read.
 */
export async function homeJoined(client: QueryClient): Promise<void> {
  await Promise.all([
    client.resetQueries({ queryKey: homeKey }),
    // A joiner's onboarding position was cached as `home` while they had no Home; the server now answers otherwise.
    // Not after the Home's reads: the rating page can be closed while they are still in flight.
    client.resetQueries({ queryKey: onboardingKey, exact: true }),
  ]);
}
