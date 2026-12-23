import { describe, expect, it } from "vitest";
import { ONBOARDING_STEPS, type OnboardingPosition } from "../../domains/onboarding/api/api";
import { ONBOARDING_SCREENS } from "../../domains/onboarding/logic/screens";
import { stepsFor } from "../../domains/onboarding/logic/steps";
import { onboardingInput, resolveRoute, type OnboardingInput, type RouteDecision, type RouteInput } from "./resolveRoute";
import { AUTH_PATHS, SHELL_PATHS, stepPath } from "./routes";

const CREATOR = stepsFor(false);
const JOINER = stepsFor(true);

const ready = (position: OnboardingPosition): OnboardingInput => ({ kind: "ready", position });

function input(over: Partial<RouteInput> & { pathname: string }): RouteInput {
  return {
    auth: "signed-in",
    onboarding: ready("done"),
    wanted: null,
    hasPendingInvite: false,
    steps: CREATOR,
    ...over,
  };
}

const wait: RouteDecision = { kind: "wait" };
const retry: RouteDecision = { kind: "retry" };
const render: RouteDecision = { kind: "render" };
const to = (path: string): RouteDecision => ({ kind: "redirect", to: path });

interface Row {
  name: string;
  input: RouteInput;
  expected: RouteDecision;
}

const rows: Row[] = [
  // Signed out
  ...["/", "/chores", "/home", "/me", "/welcome/baseline", "/nope"].map((pathname) => ({
    name: `signed out on ${pathname} goes to sign-in`,
    input: input({ auth: "signed-out", pathname }),
    expected: to("/signin"),
  })),
  ...AUTH_PATHS.filter((pathname) => pathname !== "/invite").map((pathname) => ({
    name: `signed out on ${pathname} renders`,
    input: input({ auth: "signed-out", pathname }),
    expected: render,
  })),
  { name: "signed out with an Invite on / goes to the Invite screen", input: input({ auth: "signed-out", pathname: "/", hasPendingInvite: true }), expected: to("/invite") },
  { name: "signed out with an Invite on /chores goes to the Invite screen", input: input({ auth: "signed-out", pathname: "/chores", hasPendingInvite: true }), expected: to("/invite") },
  { name: "signed out on /invite with an Invite renders", input: input({ auth: "signed-out", pathname: "/invite", hasPendingInvite: true }), expected: render },
  { name: "signed out on /invite without an Invite goes to sign-in", input: input({ auth: "signed-out", pathname: "/invite", hasPendingInvite: false }), expected: to("/signin") },
  { name: "signed in on /invite goes to Today", input: input({ auth: "signed-in", pathname: "/invite" }), expected: to("/") },
  { name: "signed out with an Invite on /signin renders", input: input({ auth: "signed-out", pathname: "/signin", hasPendingInvite: true }), expected: render },

  // Auth loading
  ...["/", "/chores", "/signin", "/welcome/home", "/nope"].map((pathname) => ({
    name: `auth loading on ${pathname} waits`,
    input: input({ auth: "loading", pathname }),
    expected: wait,
  })),

  // Onboarding unfinished (Android: no install step)
  { name: "unfinished at baseline on / goes to the step", input: input({ pathname: "/", onboarding: ready("baseline") }), expected: to("/welcome/baseline") },
  { name: "unfinished on /chores goes to the step", input: input({ pathname: "/chores", onboarding: ready("baseline") }), expected: to("/welcome/baseline") },
  { name: "unfinished on the saved step renders", input: input({ pathname: "/welcome/baseline", onboarding: ready("baseline") }), expected: render },
  { name: "unfinished on an earlier step renders (going back)", input: input({ pathname: "/welcome/baseline", onboarding: ready("preferences") }), expected: render },
  { name: "unfinished on a later step goes to the saved step", input: input({ pathname: "/welcome/preferences", onboarding: ready("restrictions") }), expected: to("/welcome/restrictions") },
  { name: "unfinished on an unknown step goes to the saved step", input: input({ pathname: "/welcome/nope", onboarding: ready("baseline") }), expected: to("/welcome/baseline") },
  { name: "unfinished on /welcome goes to the saved step", input: input({ pathname: "/welcome", onboarding: ready("baseline") }), expected: to("/welcome/baseline") },
  { name: "unfinished on /welcome/ goes to the saved step", input: input({ pathname: "/welcome/", onboarding: ready("baseline") }), expected: to("/welcome/baseline") },
  { name: "stored install shows the finish screen", input: input({ pathname: "/", onboarding: ready("install") }), expected: to("/welcome/finish") },
  { name: "stored reminders shows the finish screen", input: input({ pathname: "/", onboarding: ready("reminders") }), expected: to("/welcome/finish") },
  { name: "finish renders at install", input: input({ pathname: "/welcome/finish", onboarding: ready("install") }), expected: render },
  { name: "an old /welcome/install address renders the finish screen", input: input({ pathname: "/welcome/install", onboarding: ready("install") }), expected: render },
  { name: "an old /welcome/reminders address renders the finish screen", input: input({ pathname: "/welcome/reminders", onboarding: ready("reminders") }), expected: render },
  { name: "finish may be revisited from nowhere ahead: Preferences stored, finish goes back", input: input({ pathname: "/welcome/finish", onboarding: ready("preferences") }), expected: to("/welcome/preferences") },
  { name: "a creator past the Home step cannot reopen it", input: input({ pathname: "/welcome/home", onboarding: ready("baseline") }), expected: to("/welcome/baseline") },
  { name: "a creator further on goes from the home screen to the saved step", input: input({ pathname: "/welcome/home", onboarding: ready("preferences") }), expected: to("/welcome/preferences") },
  { name: "a creator whose saved step is home gets the home screen", input: input({ pathname: "/welcome/home", onboarding: ready("home") }), expected: render },
  { name: "a joiner never gets the home screen", input: input({ pathname: "/welcome/home", onboarding: ready("baseline"), steps: JOINER }), expected: to("/welcome/baseline") },
  { name: "no screens left counts as done", input: input({ pathname: "/welcome/finish", onboarding: ready("install"), steps: [] }), expected: to("/") },
  { name: "unfinished on /signin goes straight to the step", input: input({ pathname: "/signin", onboarding: ready("preferences"), wanted: "/chores" }), expected: to("/welcome/preferences") },

  // Onboarding unknown: never a guess
  ...["/", "/chores", "/welcome/home", "/signin"].map((pathname) => ({
    name: `onboarding loading on ${pathname} waits`,
    input: input({ pathname, onboarding: { kind: "loading" } }),
    expected: wait,
  })),
  ...["/", "/chores", "/welcome/home", "/signin"].map((pathname) => ({
    name: `onboarding problem on ${pathname} asks to try again`,
    input: input({ pathname, onboarding: { kind: "problem" } }),
    expected: retry,
  })),

  // Done
  ...SHELL_PATHS.map((pathname) => ({
    name: `done on ${pathname} renders`,
    input: input({ pathname }),
    expected: render,
  })),
  ...[...AUTH_PATHS, "/welcome/home", "/welcome", "/nope", "/welcome/baseline"].map((pathname) => ({
    name: `done on ${pathname} goes to Today`,
    input: input({ pathname }),
    expected: to("/"),
  })),
  { name: "done on /chores/ renders", input: input({ pathname: "/chores/" }), expected: render },
  { name: "done on /signin with a wanted tab goes there", input: input({ pathname: "/signin", wanted: "/chores" }), expected: to("/chores") },
  ...["//evil.test", "/signin", "/welcome/home", "https://x", "/nope"].map((wanted) => ({
    name: `done on /signin ignores wanted ${wanted}`,
    input: input({ pathname: "/signin", wanted }),
    expected: to("/"),
  })),

  // A screen under a tab (the edit screen under Me) is part of the shell, not an unknown path
  { name: "signed out on /me/edit goes to sign-in", input: input({ auth: "signed-out", pathname: "/me/edit" }), expected: to("/signin") },
  { name: "done on the old /me/completions goes to Today", input: input({ pathname: "/me/completions" }), expected: to("/") },
  { name: "done on /me/edit renders", input: input({ pathname: "/me/edit" }), expected: render },
  // The old Finances address is an unknown path now, so a stale link lands on Today.
  ...["/finances", "/finances/gastos", "/finances/gastos/groceries", "/finances/ajustes"].map((pathname) => ({
    name: `done on ${pathname} goes to Today`,
    input: input({ pathname }),
    expected: to("/"),
  })),
  { name: "done on /me/edit/ renders", input: input({ pathname: "/me/edit/" }), expected: render },
  { name: "done on /me/nope goes to Today", input: input({ pathname: "/me/nope" }), expected: to("/") },
  { name: "unfinished on /me/edit goes to the step", input: input({ pathname: "/me/edit", onboarding: ready("baseline") }), expected: to("/welcome/baseline") },
  { name: "done on /signin wanting /me/edit goes there", input: input({ pathname: "/signin", wanted: "/me/edit" }), expected: to("/me/edit") },

  // A Resident's page under Home: a parameterised path the guard must let through
  { name: "done on /home/residents/abc renders", input: input({ pathname: "/home/residents/abc" }), expected: render },
  { name: "done on /home/residents/abc/ renders", input: input({ pathname: "/home/residents/abc/" }), expected: render },
  { name: "done on /home/residents goes to Today", input: input({ pathname: "/home/residents" }), expected: to("/") },
  { name: "done on /home/residents/a/b goes to Today", input: input({ pathname: "/home/residents/a/b" }), expected: to("/") },
  { name: "signed out on a Resident page goes to sign-in", input: input({ auth: "signed-out", pathname: "/home/residents/abc" }), expected: to("/signin") },
  { name: "unfinished on a Resident page goes to the step", input: input({ pathname: "/home/residents/abc", onboarding: ready("baseline") }), expected: to("/welcome/baseline") },
  { name: "done on /signin wanting a Resident page goes there", input: input({ pathname: "/signin", wanted: "/home/residents/abc" }), expected: to("/home/residents/abc") },
  { name: "pending Invite on a Resident page goes to Today", input: input({ pathname: "/home/residents/abc", hasPendingInvite: true }), expected: to("/") },

  // Pending Invite (signed in): everything but / goes to /, before onboarding is read
  ...["/chores", "/home", "/me", "/me/edit", "/welcome/home", "/signin", "/nope"].flatMap((pathname) =>
    (["done", "baseline"] as const).map((position) => ({
      name: `pending Invite, ${position}, on ${pathname} goes to Today`,
      input: input({ pathname, hasPendingInvite: true, onboarding: ready(position) }),
      expected: to("/"),
    })),
  ),
  ...(["done", "baseline"] as const).map((position) => ({
    name: `pending Invite, ${position}, on / renders`,
    input: input({ pathname: "/", hasPendingInvite: true, onboarding: ready(position) }),
    expected: render,
  })),
  { name: "pending Invite renders / even when onboarding failed to load", input: input({ pathname: "/", hasPendingInvite: true, onboarding: { kind: "problem" } }), expected: render },
  { name: "pending Invite renders / while onboarding loads", input: input({ pathname: "/", hasPendingInvite: true, onboarding: { kind: "loading" } }), expected: render },
  { name: "pending Invite on /signin ignores wanted", input: input({ pathname: "/signin", hasPendingInvite: true, wanted: "/chores" }), expected: to("/") },
];

describe("resolveRoute table", () => {
  it.each(rows)("$name", ({ input: row, expected }) => {
    expect(resolveRoute(row)).toEqual(expected);
  });

  it("never loops: a redirect target never redirects again", () => {
    for (const row of rows) {
      const decision = resolveRoute(row.input);
      if (decision.kind !== "redirect") continue;
      const again = resolveRoute({ ...row.input, pathname: decision.to, wanted: null });
      expect(again.kind, `${row.name}: ${decision.to} redirected to ${JSON.stringify(again)}`).not.toBe("redirect");
    }
  });

  it("never loops over every path, state and device", () => {
    const paths = [
      "/", "/chores", "/home", "/me", "/me/edit", "/home/residents/abc", "/home/residents", "/signin", "/signup", "/confirm", "/invite", "/forgot-password", "/welcome", "/welcome/", "/nope", "/chores/",
      ...ONBOARDING_SCREENS.map(stepPath),
      "/welcome/install",
      "/welcome/reminders",
    ];
    const onboardings: OnboardingInput[] = [
      { kind: "loading" },
      { kind: "problem" },
      ready("done"),
      ...ONBOARDING_STEPS.map(ready),
    ];
    const wanteds = [null, "/chores", "/signin", "//evil.test", "/welcome/home"];
    let checked = 0;
    for (const auth of ["loading", "signed-out", "signed-in"] as const) {
      for (const pathname of paths) {
        for (const onboarding of onboardings) {
          for (const hasPendingInvite of [false, true]) {
            for (const steps of [CREATOR, JOINER]) {
              for (const wanted of wanteds) {
                const row = { auth, pathname, onboarding, hasPendingInvite, steps, wanted };
                const decision = resolveRoute(row);
                if (decision.kind !== "redirect") continue;
                const again = resolveRoute({ ...row, pathname: decision.to, wanted: null });
                checked += 1;
                expect(again.kind, JSON.stringify(row)).not.toBe("redirect");
              }
            }
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(100);
  });

  it("does not bounce between two redirects when the target is the wanted place", () => {
    const row = input({ pathname: "/signin", wanted: "/chores" });
    const first = resolveRoute(row);
    expect(first).toEqual(to("/chores"));
    expect(resolveRoute({ ...row, pathname: "/chores", wanted: null })).toEqual(render);
  });
});

describe("onboardingInput", () => {
  it("waits when there is no session or the progress is loading", () => {
    expect(onboardingInput(null)).toEqual({ kind: "loading" });
    expect(onboardingInput({ kind: "loading" })).toEqual({ kind: "loading" });
  });
  it("reports a problem without its detail", () => {
    expect(onboardingInput({ kind: "problem", problem: "offline" })).toEqual({ kind: "problem" });
  });
  it("carries the saved position when ready", () => {
    expect(onboardingInput({ kind: "ready", position: "preferences", joined: false })).toEqual({ kind: "ready", position: "preferences" });
  });
});
