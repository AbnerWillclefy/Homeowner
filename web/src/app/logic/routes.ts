import { screenFromId, type OnboardingScreen } from "../../domains/onboarding/logic/screens";

export const TODAY_PATH = "/";
export const CHORES_PATH = "/chores";
export const CHORES_CATALOG_PATH = "/chores/catalog";
export const HOME_PATH = "/home";
export const ME_PATH = "/me";
export const ME_EDIT_PATH = "/me/edit";
/** The weekly insights Me lists, a page of its own with the tab bar. */
export const ME_INSIGHTS_PATH = "/me/insights";
/** The global ranking, opened from Me's Ranking row. */
export const RANKING_PATH = "/ranking";
/** Choosing, renaming or leaving the nickname, opened from the ranking. */
export const NICKNAME_PATH = "/ranking/nickname";
/** The route pattern of a Resident's page, nested under the Home tab. */
const RESIDENTS_PREFIX = `${HOME_PATH}/residents`;
export const RESIDENT_PATH = `${RESIDENTS_PREFIX}/:id`;
const RESIDENT_PATTERN = new RegExp(`^${RESIDENTS_PREFIX}/([^/]+)$`);
/** A Resident's page under the Home tab. */
export const residentPath = (id: string): string => `${RESIDENTS_PREFIX}/${encodeURIComponent(id)}`;
export const SIGN_IN_PATH = "/signin";
export const SIGN_UP_PATH = "/signup";
export const CONFIRM_PATH = "/confirm";
export const FORGOT_PASSWORD_PATH = "/forgot-password";
/** A signed-out visitor with a pending Invite lands here, on the Invite's own screen. */
export const INVITE_PATH = "/invite";
export const WELCOME_PREFIX = "/welcome";

/** The four tabs, in nav order. */
/** @internal used only by tests or e2e/ */
export const SHELL_PATHS = [TODAY_PATH, CHORES_PATH, HOME_PATH, ME_PATH] as const;

/**
 * Screens that live inside the shell under a tab, so the guard lets them through. A list of exact paths, not a
 * prefix: an unknown path under a tab must still go to Today, never render a blank outlet. A screen with an id in
 * its path (a Resident under Home) is matched by `residentIdFromPath` in `isShellPath` instead.
 */
const SHELL_SUBPATHS = [ME_EDIT_PATH, ME_INSIGHTS_PATH, CHORES_CATALOG_PATH, RANKING_PATH, NICKNAME_PATH] as const;

/** The sub-pages whose artboards draw no tab bar. */
const NO_BAR_PATHS = [ME_EDIT_PATH, CHORES_CATALOG_PATH, RANKING_PATH, NICKNAME_PATH] as const;

export const hasTabBar = (path: string): boolean => !(NO_BAR_PATHS as readonly string[]).includes(normalizePath(path));

/** The screens behind `HomeGate`: with no Home they show the no-Home screen, which draws its own top bar and no tab bar. */
export const isHomeGated = (path: string): boolean => {
  const p = normalizePath(path);
  return p === TODAY_PATH || p === CHORES_PATH || p === HOME_PATH || residentIdFromPath(p) !== null;
};

/** The full-screen signed-out screens. */
/** @internal used only by tests or e2e/ */
export const AUTH_PATHS = [SIGN_IN_PATH, SIGN_UP_PATH, CONFIRM_PATH, FORGOT_PASSWORD_PATH, INVITE_PATH] as const;

/** Drops the search, the hash and a trailing slash, so `/chores/?x=1#y` is `/chores`. */
export function normalizePath(path: string): string {
  const bare = path.split("#")[0]!.split("?")[0]!;
  if (bare.length > 1 && bare.endsWith("/")) return bare.replace(/\/+$/, "") || "/";
  return bare === "" ? "/" : bare;
}

export const isAuthPath = (path: string): boolean => (AUTH_PATHS as readonly string[]).includes(normalizePath(path));

/**
 * The id in `/home/residents/<id>`, or null for any other path, including `/home/residents`, an empty id and a
 * path with more than one segment after it. Pure, so the guard can accept the page without a router.
 */
/** @internal used only by tests or e2e/ */
export function residentIdFromPath(path: string): string | null {
  const match = RESIDENT_PATTERN.exec(normalizePath(path));
  if (match === null) return null;
  try {
    return decodeURIComponent(match[1]!);
  } catch {
    return null;
  }
}

export const isShellPath = (path: string): boolean => {
  const p = normalizePath(path);
  return (
    (SHELL_PATHS as readonly string[]).includes(p) ||
    (SHELL_SUBPATHS as readonly string[]).includes(p) ||
    residentIdFromPath(p) !== null
  );
};

export function isWelcomePath(path: string): boolean {
  const p = normalizePath(path);
  return p === WELCOME_PREFIX || p.startsWith(`${WELCOME_PREFIX}/`);
}

export const stepPath = (step: OnboardingScreen): string => `${WELCOME_PREFIX}/${step}`;

/** The onboarding screen a path names, or null for anything else (including `/welcome` and unknown ids). */
export function stepFromPath(path: string): OnboardingScreen | null {
  const p = normalizePath(path);
  if (!p.startsWith(`${WELCOME_PREFIX}/`)) return null;
  return screenFromId(p.slice(WELCOME_PREFIX.length + 1));
}

/**
 * The path a signed-out person wanted, kept only if it is safe to return to: a same-origin path that is neither
 * an auth screen nor onboarding. Anything else is null, so router state can never become an open redirect.
 */
export function safeWantedPath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return null;
  const p = normalizePath(value);
  if (isAuthPath(p) || isWelcomePath(p)) return null;
  return p;
}

/** What the auth screens carry in router state between hops. */
export interface AuthRouteState {
  /** Where the person was headed before they were sent to sign in. */
  from?: string;
  email?: string;
  /** The screen that opened the code screen, so its Back goes there. */
  via?: "sign-in";
}

/** The state for the next auth screen: `patch`, with `from` always forwarded from `prev`. */
export function authState(prev: unknown, patch: Omit<AuthRouteState, "from"> = {}): AuthRouteState {
  const from = safeWantedPath((prev as AuthRouteState | null | undefined)?.from);
  return from === null ? { ...patch } : { ...patch, from };
}

/** A direct hit on /confirm has no email to confirm, so the page sends the person to sign-up. */
export function confirmNeedsEmail(state: unknown): boolean {
  const email = (state as AuthRouteState | null | undefined)?.email;
  return typeof email !== "string" || email === "";
}
