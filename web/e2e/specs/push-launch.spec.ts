import type { Page } from "@playwright/test";
import { test, expect } from "../fixtures";
import type { FakeApi } from "../mocks/api";
import { hold } from "../mocks/hold";
import { homeHandlers } from "../mocks/handlers/home";
import { onboardingHandlers } from "../mocks/handlers/onboarding";
import { FAKE_VAPID_KEY, pushHandlers } from "../mocks/handlers/push";
import { residentsHandlers } from "../mocks/handlers/residents";
import { signedInHandlers } from "../mocks/handlers/signedIn";
import { todayHandlers } from "../mocks/handlers/today";
import { RESIDENT_EMAIL, signedInResident } from "../mocks/sampleHome";
import { seedSession } from "../mocks/session";
import { withoutBoot } from "../mocks/handlers/boot";
import { launchApp } from "../pages/launch";

// What this covers: the launch re-subscribe to push reminders on a device that already granted permission and has
// a subscription. It starts only after the first page load has settled (Today's content is on screen), or after
// the fallback delay (5 s) when the page never reports one (onboarding). Without permission it sends nothing and
// shows nothing new. Also, in pt-BR and English: turning reminders on from Me's Sheet and from onboarding; turning them
// off from Me's Sheet, which holds after a relaunch; signing out, which takes the device off them, also offline; and a device that blocks notifications, where Me and onboarding say
// so and offer no button until the Resident allows them and comes back.

/**
 * Gives the page a push subscription made with the fake VAPID key, and the notification permission it should
 * report. The permission is faked in the page because headless Chromium reports "denied" even after a grant.
 */
async function withExistingSubscription(page: Page, permission: NotificationPermission) {
  await page.addInitScript(({ key, permission }) => {
    const base64 = key.replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const subscription = {
      endpoint: "https://push.example.test/e2e",
      options: { applicationServerKey: bytes.buffer },
      toJSON: () => ({ endpoint: "https://push.example.test/e2e", keys: { p256dh: "p256dh", auth: "auth" } }),
      unsubscribe: async () => {
        if ((window as unknown as { refuseUnsubscribe?: boolean }).refuseUnsubscribe) throw new DOMException("refused", "InvalidStateError");
        Object.assign(window, { unsubscribed: true });
        return true;
      },
    };
    const registration = { pushManager: { getSubscription: async () => subscription, subscribe: async () => subscription } };
    // A test changes the answer the way the Resident does in the settings, with `setPermission`.
    Object.assign(window, { permission });
    Object.defineProperty(Notification, "permission", { get: () => (window as unknown as { permission: string }).permission, configurable: true });
    Object.defineProperty(navigator.serviceWorker, "ready", { get: () => Promise.resolve(registration), configurable: true });
  }, { key: FAKE_VAPID_KEY, permission });
}

const indexOf = (api: FakeApi, method: string, path: string) =>
  api.requests.findIndex((request) => request.method === method && request.path === path);
const pushRequests = (api: FakeApi) => api.requests.filter((request) => request.path.startsWith("/push/"));

test.describe("permission granted, subscription exists", () => {
  test.beforeEach(async ({ page, fakeApi }) => {
    await withExistingSubscription(page, "granted");
    fakeApi.use(pushHandlers);
    await seedSession(page, { email: RESIDENT_EMAIL });
  });

  test.describe("on Today", () => {
    test.use({ fakeState: signedInResident() });

    test("starts after Today's first load settles, not before", async ({ page, baseURL, fakeApi }) => {
      fakeApi.use(signedInHandlers);
      withoutBoot(fakeApi);
      const dayPlan = hold(page, /\/home\/day-plan$/);
      await launchApp(page, baseURL!);

      // The held read has not reached the fake, so Today has not settled: the page is up and nothing push-related ran.
      await expect.poll(() => indexOf(fakeApi, "GET", "/me/rank")).toBeGreaterThanOrEqual(0);
      await page.waitForTimeout(1000);
      expect(indexOf(fakeApi, "GET", "/home/day-plan")).toBe(-1);
      await expect(page.getByText("Wash the dishes", { exact: true })).toHaveCount(0);
      expect(pushRequests(fakeApi)).toEqual([]);

      dayPlan.release();
      await expect(page.getByText("Wash the dishes", { exact: true })).toBeVisible();
      await expect.poll(() => indexOf(fakeApi, "PUT", "/push/subscription")).toBeGreaterThanOrEqual(0);

      const planRead = indexOf(fakeApi, "GET", "/home/day-plan");
      expect(indexOf(fakeApi, "GET", "/push/vapid-public-key")).toBeGreaterThan(planRead);
      expect(indexOf(fakeApi, "PUT", "/push/subscription")).toBeGreaterThan(indexOf(fakeApi, "GET", "/push/vapid-public-key"));
    });
  });

  test.describe("on Me", () => {
    test.use({ fakeState: signedInResident() });

    test("the Reminders row reads On with the plan's hour once the launch re-subscribe ran, and opens its Sheet", async ({ page, baseURL, fakeApi }) => {
      fakeApi.use(signedInHandlers);
      await launchApp(page, baseURL!);
      await page.getByRole("navigation").getByRole("link", { name: "Me", exact: true }).click();
      const row = page.getByRole("button", { name: /^Reminders\b/ });
      await expect(row).toContainText("On, at 7:00 AM");
      await row.click();
      await expect(page.getByRole("dialog", { name: "Reminders" }).getByText("Reminders are on for this device.")).toBeVisible();
      // The Sheet reads the session's one push hook: opening Me did not subscribe a second time.
      expect(fakeApi.requests.filter((r) => r.method === "PUT" && r.path === "/push/subscription")).toHaveLength(1);
    });
  });

  test.describe("mid-onboarding", () => {
    test("runs after the fallback delay when no page reports a first load", async ({ page, baseURL, fakeApi }) => {
      fakeApi.use(onboardingHandlers);
      fakeApi.use(homeHandlers);
      // Launching on Today starts its reads at once; with no Home they answer "none" (ADR 0016).
      fakeApi.use(todayHandlers);
      fakeApi.use(residentsHandlers);
      const started = Date.now();
      await launchApp(page, baseURL!);
      // No Home: the first step, Home.
      await expect(page).toHaveURL(/\/welcome\/home$/);

      await page.waitForTimeout(2000);
      expect(pushRequests(fakeApi)).toEqual([]);

      await expect.poll(() => indexOf(fakeApi, "PUT", "/push/subscription"), { timeout: 10_000 }).toBeGreaterThanOrEqual(0);
      expect(Date.now() - started).toBeGreaterThanOrEqual(4500);
    });
  });
});

test.describe("permission not granted", () => {
  test.use({ fakeState: signedInResident() });

  test("sends no push request and shows nothing about reminders", async ({ page, baseURL, fakeApi }) => {
    await withExistingSubscription(page, "default");
    fakeApi.use(pushHandlers);
    fakeApi.use(signedInHandlers);
    await seedSession(page, { email: RESIDENT_EMAIL });
    await launchApp(page, baseURL!);

    await expect(page.getByText("Wash the dishes", { exact: true })).toBeVisible();
    await page.waitForTimeout(1500);
    expect(pushRequests(fakeApi)).toEqual([]);
    await expect(page.getByText(/reminder|lembrete|notification|notifica/i)).toHaveCount(0);
  });
});

/** The Resident changes the permission in the device's settings and comes back to the app. */
async function comeBackWith(page: Page, permission: NotificationPermission) {
  await page.evaluate((permission) => {
    Object.assign(window, { permission });
    document.dispatchEvent(new Event("visibilitychange"));
  }, permission);
}

/** The Resident's answer when the app asks to send notifications. */
async function answerPermission(page: Page, answer: NotificationPermission) {
  await page.evaluate((answer) => {
    Notification.requestPermission = async () => {
      Object.assign(window, { permission: answer });
      return answer;
    };
  }, answer);
}

const LOCALES = [
  {
    locale: "en-US",
    me: "Me",
    title: "Reminders",
    on: "On, at 7:00 AM",
    off: "Off",
    blocked: "Blocked on this device",
    why: "Notifications are blocked for Homeowner. Allow them in your device's Settings, under Notifications.",
    enable: "Enable reminders",
    enabled: "Reminders are on for this device.",
    disable: "Turn reminders off",
    refused: "Your browser could not turn off reminders (InvalidStateError).",
    continue: "Continue",
    account: "Account",
    signOut: "Sign out",
  },
  {
    locale: "pt-BR",
    me: "Eu",
    title: "Lembretes",
    on: "Ligados, às 7:00",
    off: "Desligados",
    blocked: "Bloqueados no aparelho",
    why: "As notificações estão bloqueadas para o Homeowner. Permita-as nos Ajustes (ou Configurações) do aparelho, em Notificações.",
    enable: "Ativar lembretes",
    enabled: "Os lembretes estão ativados neste dispositivo.",
    disable: "Desligar lembretes",
    refused: "O navegador não conseguiu desligar os lembretes (InvalidStateError).",
    continue: "Continuar",
    account: "Conta",
    signOut: "Sair",
  },
] as const;

for (const l of LOCALES) {
  test.describe(`turning off and blocked, ${l.locale}`, () => {
    test.use({ locale: l.locale, viewport: { width: 390, height: 844 } });

    const row = (page: Page) => page.getByRole("button", { name: new RegExp(`^${l.title}\\b`) });
    const sheet = (page: Page) => page.getByRole("dialog", { name: l.title });

    test.describe("on Me", () => {
      test.use({ fakeState: signedInResident() });

      async function openMe(page: Page, baseURL: string, fakeApi: FakeApi, permission: NotificationPermission) {
        await withExistingSubscription(page, permission);
        fakeApi.use(pushHandlers);
        fakeApi.use(signedInHandlers);
        await seedSession(page, { email: RESIDENT_EMAIL });
        await launchApp(page, baseURL);
        await page.getByRole("navigation").getByRole("link", { name: l.me, exact: true }).click();
      }

      test("reminders turned on in the Sheet say so there and on the row", async ({ page, baseURL, fakeApi }) => {
        await openMe(page, baseURL!, fakeApi, "default");
        await expect(row(page)).toContainText(l.off);
        await row(page).click();
        await answerPermission(page, "granted");
        await sheet(page).getByRole("button", { name: l.enable }).click();

        await expect(sheet(page).getByText(l.enabled)).toBeVisible();
        await expect(sheet(page).getByRole("button", { name: l.enable })).toHaveCount(0);
        expect(indexOf(fakeApi, "PUT", "/push/subscription")).toBeGreaterThanOrEqual(0);
        await page.keyboard.press("Escape");
        await expect(row(page)).toContainText(l.on);
      });

      test("reminders turned off in the Sheet stay off after a relaunch", async ({ page, baseURL, fakeApi, context }) => {
        await openMe(page, baseURL!, fakeApi, "granted");
        await expect(row(page)).toContainText(l.on);
        await row(page).click();
        const disable = sheet(page).getByRole("button", { name: l.disable });

        await context.setOffline(true);
        await expect(disable).toBeDisabled();
        await context.setOffline(false);
        const write = hold(page, /\/push\/subscription$/);
        await disable.click();
        await expect(disable).toBeDisabled();
        write.release();

        await expect(sheet(page).getByRole("button", { name: l.enable })).toBeVisible();
        expect(await page.evaluate(() => (window as unknown as { unsubscribed?: boolean }).unsubscribed)).toBe(true);
        expect(fakeApi.requests.filter((r) => r.method === "DELETE").map((r) => r.body)).toEqual([{ endpoint: "https://push.example.test/e2e" }]);
        // Focus stays in the Sheet when the button leaves, and returns to the row when it closes.
        expect(await sheet(page).evaluate((el) => el.contains(document.activeElement))).toBe(true);
        await page.keyboard.press("Escape");
        await expect(row(page)).toBeFocused();
        await expect(row(page)).toContainText(l.off);

        const before = pushRequests(fakeApi).length;
        await page.reload();
        await expect(row(page)).toContainText(l.off);
        // Past the launch re-subscribe's fallback delay.
        await page.waitForTimeout(6000);
        expect(pushRequests(fakeApi)).toHaveLength(before);
      });

      test("signing out takes this device off the reminders before the session goes", async ({ page, baseURL, fakeApi }) => {
        await openMe(page, baseURL!, fakeApi, "granted");
        await expect(row(page)).toContainText(l.on);
        await page.getByRole("button", { name: new RegExp(`^${l.account}\\b`) }).click();
        await page.getByRole("button", { name: l.signOut, exact: true }).click();

        await expect(page).toHaveURL(/\/signin$/);
        expect(await page.evaluate(() => (window as unknown as { unsubscribed?: boolean }).unsubscribed)).toBe(true);
        expect(fakeApi.requests.filter((r) => r.method === "DELETE").map((r) => r.body)).toEqual([{ endpoint: "https://push.example.test/e2e" }]);
      });

      test("signing out offline still signs out", async ({ page, baseURL, fakeApi, context }) => {
        await openMe(page, baseURL!, fakeApi, "granted");
        await expect(row(page)).toContainText(l.on);
        await context.setOffline(true);
        await page.getByRole("button", { name: new RegExp(`^${l.account}\\b`) }).click();
        await page.getByRole("button", { name: l.signOut, exact: true }).click();
        await expect(page).toHaveURL(/\/signin$/);
      });

      test("a browser that cannot unsubscribe leaves reminders on and says so", async ({ page, baseURL, fakeApi }) => {
        await openMe(page, baseURL!, fakeApi, "granted");
        await expect(row(page)).toContainText(l.on);
        await row(page).click();
        await page.evaluate(() => Object.assign(window, { refuseUnsubscribe: true }));
        await sheet(page).getByRole("button", { name: l.disable }).click();

        await expect(sheet(page).getByRole("alert")).toHaveText(l.refused);
        await expect(sheet(page).getByRole("button", { name: l.disable })).toBeEnabled();
        expect(fakeApi.requests.filter((r) => r.method === "DELETE")).toEqual([]);
      });

      test("blocked notifications are said before any tap, and allowing them brings the button back", async ({ page, baseURL, fakeApi }) => {
        await openMe(page, baseURL!, fakeApi, "denied");
        await expect(row(page)).toContainText(l.blocked);
        await row(page).click();
        await expect(sheet(page).getByText(l.why)).toBeVisible();
        await expect(sheet(page).getByRole("button", { name: l.enable })).toHaveCount(0);

        await comeBackWith(page, "default");
        await expect(sheet(page).getByRole("button", { name: l.enable })).toBeVisible();
        await expect(sheet(page).getByText(l.why)).toHaveCount(0);

        // The Resident taps the button and answers "block" to the question.
        await answerPermission(page, "denied");
        await sheet(page).getByRole("button", { name: l.enable }).click();
        await expect(sheet(page).getByText(l.why)).toBeVisible();
        await expect(sheet(page).getByRole("button", { name: l.enable })).toHaveCount(0);

        await comeBackWith(page, "default");
        await comeBackWith(page, "denied");
        await expect(sheet(page).getByText(l.why)).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(row(page)).toContainText(l.blocked);
      });
    });

    test.describe("in onboarding", () => {
      test.use({ fakeState: { ...signedInResident(), onboardingStored: "preferences", joined: true } });

      test("blocked notifications leave Continue and no button to turn reminders on", async ({ page, baseURL, fakeApi }) => {
        await withExistingSubscription(page, "denied");
        fakeApi.use(pushHandlers);
        fakeApi.use(signedInHandlers);
        await seedSession(page, { email: RESIDENT_EMAIL });
        await launchApp(page, baseURL!);

        await expect(page.getByText(l.why)).toBeVisible();
        await expect(page.getByRole("button", { name: l.enable })).toHaveCount(0);
        await expect(page.getByRole("button", { name: l.continue, exact: true })).toBeVisible();
      });

      test("reminders turned on say so and leave Continue", async ({ page, baseURL, fakeApi }) => {
        await withExistingSubscription(page, "default");
        fakeApi.use(pushHandlers);
        fakeApi.use(signedInHandlers);
        await seedSession(page, { email: RESIDENT_EMAIL });
        await launchApp(page, baseURL!);
        await answerPermission(page, "granted");
        await page.getByRole("button", { name: l.enable }).click();

        await expect(page.getByText(l.enabled)).toBeVisible();
        await expect(page.getByRole("button", { name: l.enable })).toHaveCount(0);
        await expect(page.getByRole("button", { name: l.continue, exact: true })).toBeVisible();
      });
    });
  });
}
