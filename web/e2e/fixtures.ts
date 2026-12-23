import { test as base, expect } from "@playwright/test";
import { apiBaseUrl, cognitoClientId, cognitoRegion, passwordPolicy } from "./env";
import { createFakeCognito, type FakeCognito } from "./mocks/cognito";
import { createFakeApi, initialState, type FakeApi, type FakeState } from "./mocks/api";
import { createFakePluggyCdn, type FakePluggyCdn } from "./mocks/pluggyCdn";
import { createRouter, type Router } from "./mocks/router";
import { mutationFixture } from "./mutation/fixture";

interface Fixtures {
  /** Does nothing outside the mutation check's browser run (mutation/fixture.ts). First, so it is torn down last. */
  mutation: void;
  /** Routes every non-app request to the registered fakes; fails the test on any request nothing covered. */
  router: Router;
  /** The stateful fake API, started for every test (every screen calls /healthz). Destructure it to read the state or request log. */
  fakeApi: FakeApi;
  /** The fake Cognito. Not automatic: only specs that sign up or sign in ask for it, so any other Cognito call stays unmocked. */
  fakeCognito: FakeCognito;
  /** The stub Pluggy CDN. Not automatic: without it, any request to the CDN fails the test as unmocked. */
  pluggyCdn: FakePluggyCdn;
}

interface Options {
  /** Overrides for this test's starting FakeState: `test.use({ fakeState: { onboardingStored: "done" } })`. */
  fakeState: Partial<FakeState>;
}

export const test = base.extend<Fixtures & Options>({
  fakeState: [{}, { option: true }],

  mutation: [mutationFixture, { auto: true }],

  router: [
    async ({ page, baseURL }, use) => {
      // Headless Chromium reports notifications as blocked, which no Resident's device does before being asked. A spec
      // that needs another answer defines its own getter after this one.
      await page.addInitScript(() => {
        if ("Notification" in window) Object.defineProperty(Notification, "permission", { get: () => "default", configurable: true });
      });
      const router = createRouter();
      await router.install(page, baseURL!);
      await use(router);
      const unmocked = router.takeUnmocked();
      if (unmocked.length > 0) {
        const lines = unmocked.map((request) => `  ${request.method} ${request.url}`).join("\n");
        throw new Error(`${unmocked.length} request(s) had no fake:\n${lines}`);
      }
    },
    { auto: true },
  ],

  fakeApi: [
    async ({ router, fakeState }, use) => {
      // A new state per test, never shared, so any order and any number of runs behave the same.
      const state: FakeState = { ...initialState(), ...structuredClone(fakeState) };
      const api = createFakeApi({ baseUrl: apiBaseUrl, state });
      router.add(api);
      await use(api);
    },
    { auto: true },
  ],

  pluggyCdn: async ({ router }, use) => {
    const cdn = createFakePluggyCdn();
    router.add(cdn);
    await use(cdn);
  },

  fakeCognito: async ({ router }, use) => {
    const cognito = createFakeCognito({ region: cognitoRegion, clientId: cognitoClientId, policy: passwordPolicy });
    router.add(cognito);
    await use(cognito);
  },
});

export { expect };
