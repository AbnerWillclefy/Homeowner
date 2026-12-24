import type { Page } from "@playwright/test";
import { test, expect } from "../fixtures";
import { json } from "../mocks/api";
import { signedInHandlers } from "../mocks/handlers/signedIn";
import { voiceHandlers } from "../mocks/handlers/voice";
import { RESIDENT_EMAIL, signedInResident } from "../mocks/sampleHome";
import { seedSession } from "../mocks/session";
import { launchApp } from "../pages/launch";
import { shell, TABS } from "../pages/shell";
import { tabs } from "../pages/tabs";

// What this covers: the voice microphone in Today's page header. It shows on Today only, where the browser has speech
// recognition and not where it does not; a tap opens the panel already listening in the app language; the actions
// are reviewed, one is removed, and Apply sends only the other, after which the Chores screen shows it; the
// only request that carries speech is the JSON transcript to /home/voice/interpret; and the Sheet is a conversation:
// speaking again sends the earlier turns and the reply replaces the list, a person is picked before Apply is on, an
// already recorded action is shown and never sent, a partial answer still needs Apply, and applying ends it all.
// Closing it returns focus to the microphone, or to the page's title when the microphone is gone.
// Offline says "No connection": heard words are kept and resent by Try again, off until the connection returns.

const SPOKEN = "water the plants and sweep the porch";

/**
 * A fake recognition that "hears" the next of `spoken` shortly after each start() (the last one again, once they run out), and notes its language.
 * "error:<code>" fails with that browser error instead, once the page is offline.
 */
async function fakeRecognition(page: Page, ...spoken: string[]) {
  if (spoken.length === 0) spoken = [SPOKEN];
  await page.addInitScript((heard) => {
    const w = window as unknown as Record<string, unknown>;
    w["__voice"] = { starts: 0, aborts: 0, lang: "" };
    let turn = 0;
    const Fake = class {
      lang = "";
      onresult: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      start() {
        const state = w["__voice"] as { starts: number; lang: string };
        state.starts++;
        state.lang = this.lang;
        const words = heard[Math.min(turn++, heard.length - 1)]!;
        if (words.startsWith("error:")) {
          window.addEventListener("offline", () => this.onerror?.({ error: words.slice("error:".length) }), { once: true });
          return;
        }
        setTimeout(() => {
          this.onresult?.({ results: [[{ transcript: words }]] });
          this.onend?.();
        }, 50);
      }
      abort() {
        (w["__voice"] as { aborts: number }).aborts++;
      }
    };
    // Chromium has both names; the app prefers the standard one, so both are replaced.
    w["SpeechRecognition"] = Fake;
    w["webkitSpeechRecognition"] = Fake;
  }, spoken);
}

// "Aplicar agora" while the timer runs, "Aplicar" once it is stopped or never ran.
const APPLY_1 = /^Aplicar( agora)? · 1$/;

const mic = (page: Page) => page.getByRole("button", { name: "Voice command" });

test.use({ fakeState: signedInResident() });

test.beforeEach(async ({ page, fakeApi }) => {
  fakeApi.use(signedInHandlers);
  fakeApi.use(voiceHandlers);
  await seedSession(page, { email: RESIDENT_EMAIL });
});

test("the mic shows in Today's page header, and on no other tab", async ({ page, baseURL }) => {
  await fakeRecognition(page);
  await launchApp(page, baseURL!);
  await expect(shell.todayTools(page).locator('[data-slot="voice"]').getByRole("button", { name: "Voice command" })).toBeVisible();
  for (const name of TABS.filter((tab) => tab !== "Today")) {
    await shell.openTab(page, name);
    await shell.expectOnTab(page, name);
    await expect(mic(page)).toHaveCount(0);
  }
});

test("the mic is absent where the browser has no speech recognition", async ({ page, baseURL }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "SpeechRecognition", { value: undefined, configurable: true });
    Object.defineProperty(window, "webkitSpeechRecognition", { value: undefined, configurable: true });
  });
  await launchApp(page, baseURL!);
  await shell.expectOnToday(page);
  await expect(mic(page)).toHaveCount(0);
  await expect(shell.todayTools(page).locator('[data-slot="voice"]')).toHaveCount(0);
});

test("tap, review, remove one, Apply sends only the other and the Chores screen shows it", async ({ page, baseURL, fakeApi }) => {
  await fakeRecognition(page);
  await launchApp(page, baseURL!);

  await mic(page).click();
  const dialog = page.getByRole("dialog", { name: "Voice command" });
  expect(await page.evaluate(() => (window as unknown as { __voice: { lang: string } }).__voice.lang)).toBe("en-US");
  await expect(dialog.getByText("Water the plants · Weekly", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Sweep the porch · Weekly", { exact: true })).toBeVisible();
  // Nothing is changed until Apply.
  expect(fakeApi.requests.filter((r) => r.method === "POST" && r.path === "/home/chores")).toHaveLength(0);

  await dialog.getByRole("button", { name: "Remove: Create Chore Water the plants · Weekly" }).click();
  await expect(dialog.getByText("Water the plants · Weekly", { exact: true })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Apply · 1" }).click();
  await expect(dialog.getByText("Sweep the porch · Weekly · done", { exact: true })).toBeVisible();

  const created = fakeApi.requests.filter((r) => r.method === "POST" && r.path === "/home/chores");
  expect(created.map((r) => (r.body as { name: string }).name)).toEqual(["Sweep the porch"]);

  // The ✕ and the "Close" at the foot both close it.
  await dialog.getByRole("button", { name: "Close" }).last().click();
  await shell.openTab(page, "Chores");
  await expect(tabs.chores.chore(page, "Sweep the porch")).toBeVisible();
  await expect(tabs.chores.chore(page, "Water the plants")).toHaveCount(0);
});

/** A recognition that starts and never hears anything, so the Sheet stays on "listening". */
async function silentRecognition(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    w["__stops"] = 0;
    const Silent = class {
      start() {}
      stop() {
        (w["__stops"] as number)++;
      }
      abort() {}
    };
    w["SpeechRecognition"] = Silent;
    w["webkitSpeechRecognition"] = Silent;
  });
}

test("the commands left today show as soon as the Sheet opens, and the big mic button stops listening", async ({ page, baseURL, fakeApi }) => {
  fakeApi.state.voiceRemaining = 4;
  await silentRecognition(page);
  await launchApp(page, baseURL!);
  await mic(page).click();
  const dialog = page.getByRole("dialog", { name: "Voice command" });
  await expect(dialog.getByText("Voice commands left today: 4", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Listening. Say what you want done.", { exact: true })).toBeVisible();
  await expect(dialog.getByText(/^“I folded the laundry/)).toBeVisible();
  const stop = dialog.getByRole("button", { name: "Stop listening" });
  expect((await stop.boundingBox())!.width).toBeGreaterThanOrEqual(72);
  await stop.click();
  expect(await page.evaluate(() => (window as unknown as { __stops: number }).__stops)).toBe(1);
});

test("a failed read of the count shows no count, never 0", async ({ page, baseURL, fakeApi }) => {
  fakeApi.override("GET /home/voice", json(500, { error: "boom" }));
  await silentRecognition(page);
  await launchApp(page, baseURL!);
  await mic(page).click();
  const dialog = page.getByRole("dialog", { name: "Voice command" });
  await expect(dialog.getByText("Listening. Say what you want done.", { exact: true })).toBeVisible();
  await expect(dialog.getByText(/Voice commands left today/)).toHaveCount(0);
});

test("the only request carrying speech is the JSON transcript to /home/voice/interpret", async ({ page, baseURL, fakeApi }) => {
  await fakeRecognition(page);
  const carrying: { url: string; type: string | undefined }[] = [];
  page.on("request", (request) => {
    if (request.method() !== "OPTIONS" && (request.postData() ?? "").includes("sweep the porch")) {
      carrying.push({ url: new URL(request.url()).pathname, type: request.headers()["content-type"] });
    }
  });
  await launchApp(page, baseURL!);
  await mic(page).click();
  await expect(page.getByRole("dialog").getByRole("button", { name: "Apply · 2" })).toBeVisible();
  expect(carrying).toHaveLength(1);
  expect(carrying[0]!.url).toBe("/home/voice/interpret");
  expect(carrying[0]!.type).toContain("application/json");
  expect(fakeApi.requests.find((r) => r.path === "/home/voice/interpret")?.body).toEqual({ transcript: SPOKEN, locale: "en-US", history: [] });
});

for (const [spoken, message] of [
  ["nothing", "I did not catch that. Say it again."],
  ["too many", "That is too much at once. Split it into smaller commands."],
] as const) {
  test(`"${spoken}" shows its message and changes nothing`, async ({ page, baseURL, fakeApi }) => {
    await fakeRecognition(page, spoken);
    await launchApp(page, baseURL!);
    await mic(page).click();
    await expect(page.getByRole("dialog").getByText(message)).toBeVisible();
    await expect(page.getByRole("dialog").getByRole("button", { name: "Say it again" })).toBeVisible();
    expect(fakeApi.requests.filter((r) => r.method === "POST" && r.path === "/home/chores")).toHaveLength(0);
  });
}

const UNAVAILABLE = "Voice is not available right now.";

/** A fake recognition that fails to start with the browser's error `code`. */
async function failingRecognition(page: Page, code: string) {
  await page.addInitScript((error) => {
    const Fake = class {
      onerror: ((e: unknown) => void) | null = null;
      start() {
        setTimeout(() => this.onerror?.({ error }), 50);
      }
      abort() {}
    };
    const w = window as unknown as Record<string, unknown>;
    w["SpeechRecognition"] = Fake;
    w["webkitSpeechRecognition"] = Fake;
  }, code);
}

test("microphone permission refused explains how to allow it, with no request", async ({ page, baseURL, fakeApi }) => {
  await failingRecognition(page, "not-allowed");
  await launchApp(page, baseURL!);
  await mic(page).click();
  await expect(page.getByRole("dialog").getByText("Allow the microphone in your phone or browser settings.")).toBeVisible();
  await expect(page.getByRole("dialog").getByRole("button", { name: "Try again" })).toBeVisible();
  expect(fakeApi.requests.some((r) => r.path === "/home/voice/interpret")).toBe(false);
});

test("Safari with Siri off says voice is unavailable and the mic is gone once the panel closes", async ({ page, baseURL }) => {
  await failingRecognition(page, "service-not-allowed");
  await launchApp(page, baseURL!);
  await mic(page).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Voice is not available on this device.")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Say it again" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(mic(page)).toHaveCount(0);
  await expect(shell.title(page, "Today")).toBeFocused();
});

test("closing the Sheet puts focus back on the microphone, or on the page's title when the microphone is gone", async ({ page, baseURL, context }) => {
  await silentRecognition(page);
  await launchApp(page, baseURL!);
  const dialog = page.getByRole("dialog", { name: "Voice command" });

  await mic(page).click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(mic(page)).toBeFocused();

  await mic(page).click();
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(mic(page)).toBeFocused();

  await mic(page).click();
  await expect(dialog).toBeVisible();
  await context.setOffline(true);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(mic(page)).toHaveCount(0);
  await expect(shell.title(page, "Today")).toBeFocused();
});

test("the Resident is asked which Task, and Apply stays off until one is picked", async ({ page, baseURL, fakeApi }) => {
  // The fake opens the Tasks around 2030-01-15, so the day words are the same on any run.
  await page.clock.setFixedTime(new Date("2030-01-15T10:30:00-03:00"));
  await fakeRecognition(page, "complete the laundry");
  await launchApp(page, baseURL!);
  await mic(page).click();
  const dialog = page.getByRole("dialog", { name: "Voice command" });
  const confirm = dialog.getByRole("button", { name: /^Apply/ });
  await expect(dialog.getByText("Laundry · today")).toBeVisible();
  await expect(dialog.getByText("Laundry · day before yesterday")).toBeVisible();
  await expect(confirm).toBeDisabled();
  // The timer waits while a pick is open, and says so.
  await expect(dialog.getByText("The timer waits while you choose")).toBeVisible();
  await expect(confirm).toHaveAccessibleDescription(/^The timer waits while you choose/);
  await dialog.getByText("Laundry · day before yesterday").click();
  await expect(confirm).toBeEnabled();
  await expect(dialog.getByText("Applies in 3 s", { exact: true }).first()).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Remove: Take Laundry" })).toBeVisible();
  expect(fakeApi.requests.some((r) => r.path.startsWith("/home/tasks/"))).toBe(false);
});

test("an open pick has no remove button, and speaking again is the way out", async ({ page, baseURL }) => {
  // The fake opens the Tasks around 2030-01-15, so the day words are the same on any run.
  await page.clock.setFixedTime(new Date("2030-01-15T10:30:00-03:00"));
  await fakeRecognition(page, "complete the laundry");
  await launchApp(page, baseURL!);
  await mic(page).click();
  const dialog = page.getByRole("dialog", { name: "Voice command" });
  await expect(dialog.getByText("Laundry · today")).toBeVisible();
  await expect(dialog.getByRole("button", { name: /^Remove/ })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Say it again" })).toBeVisible();
});

test("one failed action does not stop the others and its reason is shown", async ({ page, baseURL, fakeApi }) => {
  fakeApi.override("POST /home/tasks/{id}/take", (request, state) =>
    request.params.id === "task-b" ? json(409, { error: "not_proposed" }) : json(200, state.dayPlan),
  );
  await fakeRecognition(page, "three tasks");
  await launchApp(page, baseURL!);
  await mic(page).click();
  const dialog = page.getByRole("dialog", { name: "Voice command" });
  await dialog.getByRole("button", { name: /^Apply now · 3$/ }).click();
  await expect(dialog.getByText(/ · done$/)).toHaveCount(2);
  await expect(dialog.getByRole("listitem").filter({ hasText: "Dishes" })).toContainText("Dishes · That Task changed since you looked.");
  expect(fakeApi.requests.filter((r) => r.path.endsWith("/take")).map((r) => r.path)).toEqual([
    "/home/tasks/task-a/take",
    "/home/tasks/task-b/take",
    "/home/tasks/task-c/take",
  ]);
});

test("after the last command of the day the next tap says so and sends nothing", async ({ page, baseURL, fakeApi }) => {
  await fakeRecognition(page, "the last one");
  await launchApp(page, baseURL!);
  await mic(page).click();
  const dialog = page.getByRole("dialog", { name: "Voice command" });
  await expect(dialog.getByText("Voice commands left today: 0")).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).click();
  await mic(page).click();
  await expect(dialog.getByText("You have used today's voice commands. They reset tomorrow.")).toBeVisible();
  expect(fakeApi.requests.filter((r) => r.path === "/home/voice/interpret")).toHaveLength(1);
});

test("the limit gate lifts on the next local day and the tap reaches the server", async ({ page, baseURL, fakeApi }) => {
  await page.clock.setFixedTime(new Date("2030-01-15T22:00:00-03:00"));
  await fakeRecognition(page, "the last one");
  await launchApp(page, baseURL!);
  await mic(page).click();
  const dialog = page.getByRole("dialog", { name: "Voice command" });
  await expect(dialog.getByText("Voice commands left today: 0")).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).click();
  await page.clock.setFixedTime(new Date("2030-01-16T08:00:00-03:00"));
  await mic(page).click();
  await expect.poll(() => fakeApi.requests.filter((r) => r.path === "/home/voice/interpret").length).toBe(2);
});

test.describe("a phone in another timezone than the Home", () => {
  // Lisbon is 3 hours ahead of the Home (São Paulo): at 02:00 in São Paulo the server has reset, Lisbon's day has not.
  test.use({ timezoneId: "Europe/Lisbon" });

  test("the limit gate lifts on the Home's next day, not the phone's", async ({ page, baseURL, fakeApi }) => {
    await page.clock.setFixedTime(new Date("2030-01-15T22:00:00-03:00"));
    await fakeRecognition(page, "the last one");
    await launchApp(page, baseURL!);
    await mic(page).click();
    const dialog = page.getByRole("dialog", { name: "Voice command" });
    await expect(dialog.getByText("Voice commands left today: 0")).toBeVisible();
    await dialog.getByRole("button", { name: "Close" }).click();
    await page.clock.setFixedTime(new Date("2030-01-16T02:00:00-03:00"));
    await mic(page).click();
    await expect.poll(() => fakeApi.requests.filter((r) => r.path === "/home/voice/interpret").length).toBe(2);
  });
});

test("a 429 shows the limit message", async ({ page, baseURL }) => {
  await fakeRecognition(page, "limit");
  await launchApp(page, baseURL!);
  await mic(page).click();
  await expect(page.getByRole("dialog").getByText("You have used today's voice commands. They reset tomorrow.")).toBeVisible();
});

test("a 504 offers Try again, which sends the same words and changes nothing", async ({ page, baseURL, fakeApi }) => {
  await fakeRecognition(page, "slow");
  await launchApp(page, baseURL!);
  await mic(page).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("I could not understand right now")).toBeVisible();
  await expect(dialog.getByText("Nothing was changed. Try again.", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Try again" }).click();
  await expect.poll(() => fakeApi.requests.filter((r) => r.path === "/home/voice/interpret").length).toBe(2);
  const bodies = fakeApi.requests.filter((r) => r.path === "/home/voice/interpret").map((r) => r.body);
  expect(bodies[1]).toEqual(bodies[0]);
  expect(fakeApi.requests.filter((r) => r.method !== "GET" && r.path !== "/home/voice/interpret")).toHaveLength(0);
});

for (const copy of [
  { locale: "en-US", mic: "Voice command", offline: "No connection", note: "Nothing was changed. Try again when you are back online.", retry: "Try again", again: "Say it again" },
  { locale: "pt-BR", mic: "Comando de voz", offline: "Sem conexão", note: "Nada foi alterado. Tente de novo quando a internet voltar.", retry: "Tentar de novo", again: "Falar de novo" },
]) {
  test.describe(`offline (${copy.locale})`, () => {
    test.use({ locale: copy.locale });

    const sheet = (page: Page) => page.getByRole("dialog", { name: copy.mic });
    const retry = (page: Page) => sheet(page).getByRole("button", { name: copy.retry });
    const again = (page: Page) => sheet(page).getByRole("button", { name: copy.again });
    const starts = (page: Page) => page.evaluate(() => (window as unknown as { __voice: { starts: number } }).__voice.starts);
    const open = async (page: Page, baseURL: string | undefined) => {
      await launchApp(page, baseURL!);
      await page.getByRole("button", { name: copy.mic }).click();
    };
    /** Makes interpret fail as with no connection, and returns the bodies it was sent. */
    async function cutInterpret(page: Page) {
      const bodies: unknown[] = [];
      await page.route("**/home/voice/interpret", (route) => {
        if (route.request().method() === "OPTIONS") return route.fallback();
        bodies.push(route.request().postDataJSON());
        return route.abort();
      });
      return bodies;
    }

    test("a lost connection keeps the words, and Try again sends them once it is back", async ({ page, baseURL, context }) => {
      await fakeRecognition(page);
      const cut = await cutInterpret(page);
      await launchApp(page, baseURL!);
      await page.getByRole("button", { name: copy.mic }).click();
      await context.setOffline(true);
      await expect(sheet(page).getByText(copy.offline)).toBeVisible();
      await expect(sheet(page).getByText(copy.note, { exact: true })).toBeVisible();
      await expect(sheet(page).getByText(SPOKEN, { exact: true })).toBeVisible();
      await expect(retry(page)).toBeDisabled();
      await expect(again(page)).toHaveCount(0);

      await page.unroute("**/home/voice/interpret");
      await context.setOffline(false);
      await expect(retry(page)).toBeEnabled();
      const sent = page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/home/voice/interpret"));
      await retry(page).click();
      expect(cut).toHaveLength(1);
      expect((await sent).postDataJSON()).toEqual(cut[0]);
      await expect(sheet(page).getByText("Water the plants", { exact: false }).first()).toBeVisible();
      expect(await starts(page)).toBe(1);
    });

    test("on a later turn, Try again sends the same earlier turns", async ({ page, baseURL, context }) => {
      await fakeRecognition(page, "water and sweep", "and add a thing");
      await open(page, baseURL);
      await expect(sheet(page).getByText("Water the plants", { exact: false }).first()).toBeVisible();
      const cut = await cutInterpret(page);
      await again(page).click();
      await context.setOffline(true);
      await expect(sheet(page).getByText(copy.offline)).toBeVisible();
      await context.setOffline(false);
      await retry(page).click();
      await expect.poll(() => cut.length).toBe(2);
      expect((cut[0] as { history: unknown[] }).history).toHaveLength(1);
      expect(cut[1]).toEqual(cut[0]);
    });

    test("a browser that cannot listen offline offers to speak again, never the earlier words", async ({ page, baseURL, context }) => {
      await fakeRecognition(page, "water and sweep", "error:network");
      await open(page, baseURL);
      await expect(sheet(page).getByText("Water the plants", { exact: false }).first()).toBeVisible();
      await again(page).click();
      await context.setOffline(true);
      await expect(sheet(page).getByText(copy.offline)).toBeVisible();
      await expect(again(page)).toBeVisible();
      await expect(retry(page)).toHaveCount(0);
      await expect(sheet(page).getByText("water and sweep", { exact: true })).toHaveCount(0);
    });

    test("Try again after an AI failure is off while offline", async ({ page, baseURL, context }) => {
      await fakeRecognition(page, "slow");
      await open(page, baseURL);
      await expect(retry(page)).toBeEnabled();
      await context.setOffline(true);
      await expect(retry(page)).toBeDisabled();
    });
  });
}

test("a transcript over 500 characters is never sent", async ({ page, baseURL, fakeApi }) => {
  await fakeRecognition(page, "a".repeat(501));
  await launchApp(page, baseURL!);
  await mic(page).click();
  await expect(page.getByRole("dialog").getByText("I did not catch that. Say it again.")).toBeVisible();
  expect(fakeApi.requests.some((r) => r.path === "/home/voice/interpret")).toBe(false);
});

test("a 503 from interpret says voice is unavailable", async ({ page, baseURL }) => {
  await fakeRecognition(page, "unavailable");
  await launchApp(page, baseURL!);
  await mic(page).click();
  await expect(page.getByRole("dialog").getByText(UNAVAILABLE)).toBeVisible();
});

test("closing while listening aborts the recognition and sends nothing", async ({ page, baseURL, fakeApi }) => {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    w["__aborts"] = 0;
    const Fake = class {
      start() {}
      abort() {
        (w["__aborts"] as number)++;
      }
    };
    w["SpeechRecognition"] = Fake;
    w["webkitSpeechRecognition"] = Fake;
  });
  await launchApp(page, baseURL!);
  await mic(page).click();
  await expect(page.getByRole("dialog").getByText("Listening. Say what you want done.")).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __aborts: number }).__aborts)).toBe(1);
  expect(fakeApi.requests.some((r) => r.path === "/home/voice/interpret")).toBe(false);
});

test.describe("pt-BR", () => {
  test.use({ locale: "pt-BR" });
  // The fake plans 2030-01-15 in the Home's zone, so the day words are the same on any run.
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date("2030-01-15T10:30:00-03:00"));
  });

  const sheet = (page: Page) => page.getByRole("dialog", { name: "Comando de voz" });
  const open = async (page: Page, baseURL: string | undefined) => {
    await launchApp(page, baseURL!);
    await page.getByRole("button", { name: "Comando de voz" }).click();
  };

  test("listens in Brazilian Portuguese and words the actions in it", async ({ page, baseURL }) => {
    await fakeRecognition(page);
    await open(page, baseURL);
    await expect(sheet(page).getByText("Criar Afazer", { exact: true })).toHaveCount(2);
    await expect(sheet(page).getByText("Water the plants · Semanal", { exact: true })).toBeVisible();
    // The words I said are the bubble, and the old "Nada muda até você confirmar." is gone.
    await expect(sheet(page).getByText(SPOKEN, { exact: true })).toBeVisible();
    await expect(sheet(page).getByText("Nada muda até você confirmar.")).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { __voice: { lang: string } }).__voice.lang)).toBe("pt-BR");
  });

  test("speaking again sends the earlier turns, and the corrected list replaces the first", async ({ page, baseURL, fakeApi }) => {
    await fakeRecognition(page, "i did the dishes yesterday", "no, the day before");
    await open(page, baseURL);
    await expect(sheet(page).getByText("Wash the dishes · ontem", { exact: true })).toBeVisible();
    await sheet(page).getByRole("button", { name: "Falar de novo" }).click();
    await expect(sheet(page).getByText("Wash the dishes · anteontem", { exact: true })).toBeVisible();
    await expect(sheet(page).getByText("Wash the dishes · ontem", { exact: true })).toHaveCount(0);
    const [first, second] = fakeApi.requests.filter((r) => r.path === "/home/voice/interpret").map((r) => r.body as { history: { transcript: string; actions: { on: string }[] }[] });
    expect(first!.history).toEqual([]);
    expect(second!.history.map((turn) => [turn.transcript, turn.actions[0]!.on])).toEqual([["i did the dishes yesterday", "2030-01-14"]]);
    await sheet(page).getByRole("button", { name: APPLY_1 }).click();
    await expect(sheet(page).getByText("Feito: 1.", { exact: true })).toBeVisible();
    expect(fakeApi.requests.filter((r) => r.path === "/home/chores/chore-1/completions").map((r) => r.body)).toEqual([{ on: "2030-01-13", residentIds: ["resident-1"] }]);
  });

  test("a removal is in the history the next request sends, and an action can be added", async ({ page, baseURL, fakeApi }) => {
    await fakeRecognition(page, "water and sweep", "and add a thing");
    await open(page, baseURL);
    await sheet(page).getByRole("button", { name: /^Remover: Criar Afazer Water the plants/ }).click();
    await sheet(page).getByRole("button", { name: "Falar de novo" }).click();
    // The reply is the earlier list as sent (the sweeping only) plus the new Chore, so no watering comes back.
    await expect(sheet(page).getByText("Sweep the porch · Semanal", { exact: true })).toHaveCount(2);
    await expect(sheet(page).getByText("Water the plants", { exact: false })).toHaveCount(0);
    const [, second] = fakeApi.requests.filter((r) => r.path === "/home/voice/interpret").map((r) => r.body as { history: { actions: { choreName: string }[] }[] });
    expect(second!.history[0]!.actions.map((a) => a.choreName)).toEqual(["Sweep the porch"]);
  });

  test("a person is picked before Apply is on", async ({ page, baseURL, fakeApi }) => {
    await fakeRecognition(page, "who did the dishes");
    await open(page, baseURL);
    const apply = sheet(page).getByRole("button", { name: /^Aplicar/ });
    await expect(sheet(page).getByText("Com quem?", { exact: true }).first()).toBeVisible();
    await expect(apply).toBeDisabled();
    await sheet(page).getByRole("button", { name: "Bruna Souza" }).click();
    await expect(apply).toBeEnabled();
    await expect(sheet(page).getByText("Wash the dishes · para Bruna Souza", { exact: true })).toBeVisible();
    await apply.click();
    await expect(sheet(page).getByText("Feito: 1.", { exact: false })).toBeVisible();
    expect(fakeApi.requests.filter((r) => r.path === "/home/chores/chore-1/completions").map((r) => r.body)).toEqual([{ on: "2030-01-15", residentIds: ["resident-2"] }]);
  });

  test("an already recorded action is shown muted, never counted and never sent", async ({ page, baseURL, fakeApi }) => {
    await fakeRecognition(page, "recorded");
    await open(page, baseURL);
    await expect(sheet(page).getByText("Take out the trash · Já registrado ontem", { exact: true })).toBeVisible();
    // Only the dishes can be removed: the recorded row has no remove button.
    await expect(sheet(page).getByRole("button", { name: /^Remover/ })).toHaveCount(1);
    await sheet(page).getByRole("button", { name: APPLY_1 }).click();
    await expect(sheet(page).getByText("Feito: 1.", { exact: false })).toBeVisible();
    expect(fakeApi.requests.filter((r) => r.path.endsWith("/completions")).map((r) => r.path)).toEqual(["/home/chores/chore-1/completions"]);
  });

  test("a partial answer says part was not understood, and Apply is still required", async ({ page, baseURL, fakeApi }) => {
    await fakeRecognition(page, "partial");
    await open(page, baseURL);
    const apply = sheet(page).getByRole("button", { name: APPLY_1 });
    await expect(sheet(page).getByText("Não entendi parte da frase. Confira antes de aplicar.")).toBeVisible();
    await expect(apply).toHaveAccessibleDescription("Não entendi parte da frase. Confira antes de aplicar.");
    expect(fakeApi.requests.filter((r) => r.method === "POST" && r.path === "/home/chores")).toHaveLength(0);
    await apply.click();
    await expect(sheet(page).getByText(/ · feito$/)).toBeVisible();
  });

  test("a partial answer quotes the words not understood, which are not counted or sent, and removing the quote keeps the gate", async ({ page, baseURL, fakeApi }) => {
    await fakeRecognition(page, "partial");
    await open(page, baseURL);
    await expect(sheet(page).getByText("Não entendi", { exact: true })).toBeVisible();
    await expect(sheet(page).getByText("“partial”", { exact: true })).toBeVisible();
    const apply = sheet(page).getByRole("button", { name: APPLY_1 });
    await expect(apply).toBeVisible();
    await sheet(page).getByRole("button", { name: "Remover: Não entendi “partial”" }).click();
    await expect(sheet(page).getByText("“partial”", { exact: true })).toHaveCount(0);
    await expect(sheet(page).getByText("Não entendi parte da frase. Confira antes de aplicar.")).toBeVisible();
    await expect(apply).toBeVisible();
    await apply.click();
    await expect(sheet(page).getByText(/ · feito$/)).toHaveCount(1);
    expect(fakeApi.requests.filter((r) => r.method === "POST" && r.path !== "/home/voice/interpret").map((r) => r.path)).toEqual(["/home/chores/chore-1/completions"]);
  });

  test("a Chore action says it always asks, and Apply is described by it", async ({ page, baseURL }) => {
    await fakeRecognition(page);
    await open(page, baseURL);
    const reason = "Criar ou editar um Afazer sempre pede confirmação.";
    await expect(sheet(page).getByText(reason)).toBeVisible();
    await expect(sheet(page).getByRole("button", { name: "Aplicar · 2" })).toHaveAccessibleDescription(reason);
  });

  test("a failed residents read shows Retry and keeps Apply off until it succeeds", async ({ page, baseURL, fakeApi }) => {
    await fakeRecognition(page, "i did the dishes yesterday");
    await launchApp(page, baseURL!);
    // After the launch reads end, so the failure lands on the read the open Sheet makes and not on one the page made.
    await page.waitForLoadState("networkidle");
    fakeApi.override("GET /home/residents", json(500, { error: "internal error" }), { once: true });
    await page.getByRole("button", { name: "Comando de voz" }).click();
    const apply = sheet(page).getByRole("button", { name: APPLY_1 });
    await expect(sheet(page).getByRole("alert")).toContainText("Não deu para carregar os moradores do lar.");
    await expect(apply).toBeDisabled();
    await sheet(page).getByRole("alert").getByRole("button", { name: "Tentar de novo" }).click();
    await expect(apply).toBeEnabled();
    expect(fakeApi.requests.filter((r) => r.path.endsWith("/completions"))).toHaveLength(0);
  });

  test("a Resident the app does not hold fails the action, with no name and no request", async ({ page, baseURL, fakeApi }) => {
    await fakeRecognition(page, "stranger");
    await open(page, baseURL);
    await expect(sheet(page).getByText("resident-9")).toHaveCount(0);
    await sheet(page).getByRole("button", { name: APPLY_1 }).click();
    await expect(sheet(page).getByText("Esse morador não está no lar.")).toBeVisible();
    expect(fakeApi.requests.filter((r) => r.path.endsWith("/completions"))).toHaveLength(0);
  });

  test("a record's conflict is told in the app's words, and results end the conversation", async ({ page, baseURL, fakeApi }) => {
    fakeApi.override("POST /home/chores/{id}/completions", () => json(409, { error: "already_recorded" }));
    await fakeRecognition(page, "i did the dishes yesterday", "something new");
    await open(page, baseURL);
    await sheet(page).getByRole("button", { name: APPLY_1 }).click();
    await expect(sheet(page).getByText(/ · Esta conclusão já foi registrada\. Veja no Histórico\.$/)).toBeVisible();
    await expect(sheet(page).getByRole("status").filter({ hasText: "Feito" })).toHaveText("Feito: 0. Não foi possível: 1. A conversa recomeça e o histórico foi limpo.");
    // Back to listening: the next words start a new conversation with no history.
    await sheet(page).getByRole("button", { name: "Falar de novo" }).click();
    await expect(sheet(page).getByText("Criar Afazer", { exact: true })).toHaveCount(2);
    const bodies = fakeApi.requests.filter((r) => r.path === "/home/voice/interpret").map((r) => r.body as { history: unknown[] });
    expect(bodies.map((b) => b.history.length)).toEqual([0, 0]);
  });

  test("when every action is done, the results say only how many, and the conversation still ends", async ({ page, baseURL, fakeApi }) => {
    await fakeRecognition(page, "i did the dishes yesterday", "something new");
    await open(page, baseURL);
    await sheet(page).getByRole("button", { name: APPLY_1 }).click();
    await expect(sheet(page).getByRole("status").filter({ hasText: "Feito" })).toHaveText("Feito: 1.");
    await sheet(page).getByRole("button", { name: "Falar de novo" }).click();
    await expect(sheet(page).getByText("Criar Afazer", { exact: true })).toHaveCount(2);
    const bodies = fakeApi.requests.filter((r) => r.path === "/home/voice/interpret").map((r) => r.body as { history: unknown[] });
    expect(bodies.map((b) => b.history.length)).toEqual([0, 0]);
  });

  test("a refused Task's result says it was refused, not done", async ({ page, baseURL, fakeApi }) => {
    const refuse = { kind: "refuse", taskId: "task-a", choreName: "Tirar o lixo", request: { method: "POST", path: "/home/tasks/task-a/refuse" } };
    fakeApi.override("POST /home/voice/interpret", () => json(200, { status: "ok", actions: [refuse], remaining: 8 }));
    fakeApi.override("POST /home/tasks/{id}/refuse", (_, state) => json(200, state.dayPlan));
    await fakeRecognition(page, "refuse");
    await open(page, baseURL);
    await sheet(page).getByRole("button", { name: APPLY_1 }).click();
    await expect(sheet(page).getByText("Tirar o lixo · recusada", { exact: true })).toBeVisible();
  });

  test("closing the Sheet drops the conversation", async ({ page, baseURL, fakeApi }) => {
    await fakeRecognition(page, "i did the dishes yesterday", "add a thing");
    await open(page, baseURL);
    await expect(sheet(page).getByText("Wash the dishes · ontem", { exact: true })).toBeVisible();
    await sheet(page).getByRole("button", { name: "Fechar" }).first().click();
    await page.getByRole("button", { name: "Comando de voz" }).click();
    await expect(sheet(page).getByText("Criar Afazer", { exact: true }).first()).toBeVisible();
    const bodies = fakeApi.requests.filter((r) => r.path === "/home/voice/interpret").map((r) => r.body as { history: unknown[] });
    expect(bodies.map((b) => b.history.length)).toEqual([0, 0]);
  });
});

test.describe("apply timer (pt-BR)", () => {
  test.use({ locale: "pt-BR" });

  const sheet = (page: Page) => page.getByRole("dialog", { name: "Comando de voz" });
  const completions = (fakeApi: { requests: { path: string }[] }) => fakeApi.requests.filter((r) => r.path.endsWith("/completions") || r.path.endsWith("/take"));

  /** Opens the Sheet and freezes the page clock once the countdown shows, so `runFor` decides when it ends. */
  async function listen(page: Page, baseURL: string | undefined, ...spoken: string[]) {
    await page.clock.install({ time: new Date("2030-01-15T10:30:00-03:00") });
    await fakeRecognition(page, ...spoken);
    await launchApp(page, baseURL!);
    await page.getByRole("button", { name: "Comando de voz" }).click();
    await expect(sheet(page).getByRole("progressbar", { name: "Tempo para aplicar" })).toBeVisible();
    await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 50));
  }

  test("one action applies after 3 seconds and not before, with the countdown on screen", async ({ page, baseURL, fakeApi }) => {
    await listen(page, baseURL, "i did the dishes yesterday");
    await expect(sheet(page).getByText(/^Aplica em \d s$/).first()).toBeVisible();
    await page.clock.runFor(2000);
    expect(completions(fakeApi)).toHaveLength(0);
    await page.clock.runFor(1500);
    await expect(sheet(page).getByText("Feito: 1.", { exact: false })).toBeVisible();
    expect(completions(fakeApi)).toHaveLength(1);
  });

  test("three actions apply after 5 seconds, announced once", async ({ page, baseURL, fakeApi }) => {
    fakeApi.override("POST /home/tasks/{id}/take", (_, state) => json(200, state.dayPlan));
    await listen(page, baseURL, "three tasks");
    await expect(sheet(page).getByRole("status").filter({ hasText: "Aplica em 5 segundos" })).toHaveCount(1);
    await page.clock.runFor(3600);
    expect(completions(fakeApi)).toHaveLength(0);
    await page.clock.runFor(1500);
    await expect(sheet(page).getByText("Feito: 3.", { exact: false })).toBeVisible();
    expect(completions(fakeApi)).toHaveLength(3);
  });

  test("going offline stops the timer and keeps the list, sending nothing", async ({ page, baseURL, fakeApi, context }) => {
    await listen(page, baseURL, "i did the dishes yesterday");
    await context.setOffline(true);
    await page.clock.runFor(10_000);
    await expect(sheet(page).getByText("Tempo parado")).toBeVisible();
    await expect(sheet(page).getByText("Wash the dishes · ontem", { exact: true })).toBeVisible();
    await expect(sheet(page).getByRole("button", { name: "Falar de novo" })).toBeDisabled();
    expect(completions(fakeApi)).toHaveLength(0);
  });

  test("Cancel stops the timer and keeps the list to apply by hand", async ({ page, baseURL, fakeApi }) => {
    await listen(page, baseURL, "i did the dishes yesterday");
    await sheet(page).getByRole("button", { name: "Cancelar" }).click();
    await expect(sheet(page).getByText("Tempo parado")).toBeVisible();
    await expect(sheet(page).getByText("Wash the dishes · ontem", { exact: true })).toBeVisible();
    await page.clock.runFor(10_000);
    expect(completions(fakeApi)).toHaveLength(0);
    await sheet(page).getByRole("button", { name: "Aplicar · 1" }).click();
    await expect(sheet(page).getByText("Feito: 1.", { exact: false })).toBeVisible();
  });

  test("a tap on the list pauses it until Continuar", async ({ page, baseURL, fakeApi }) => {
    await listen(page, baseURL, "i did the dishes yesterday");
    await sheet(page).getByText("Wash the dishes · ontem", { exact: true }).click();
    await expect(sheet(page).getByText("Pausado")).toBeVisible();
    await page.clock.runFor(10_000);
    expect(completions(fakeApi)).toHaveLength(0);
    await sheet(page).getByRole("button", { name: "Continuar" }).click();
    await expect(sheet(page).getByText(/^Aplica em \d s$/).first()).toBeVisible();
    await page.clock.runFor(4000);
    await expect(sheet(page).getByText("Feito: 1.", { exact: false })).toBeVisible();
  });

  test("focus landing in the list pauses it too, for the keyboard", async ({ page, baseURL }) => {
    await listen(page, baseURL, "i did the dishes yesterday");
    await sheet(page).getByRole("button", { name: /^Remover/ }).focus();
    await expect(sheet(page).getByText("Pausado")).toBeVisible();
  });

  test("hiding the page cancels it and nothing is applied", async ({ page, baseURL, fakeApi }) => {
    await listen(page, baseURL, "i did the dishes yesterday");
    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect(sheet(page).getByText("Tempo parado")).toBeVisible();
    await page.clock.runFor(10_000);
    expect(completions(fakeApi)).toHaveLength(0);
  });

  test("the microphone stops it, and the new reply starts a new timer", async ({ page, baseURL, fakeApi }) => {
    await listen(page, baseURL, "i did the dishes yesterday", "no, the day before");
    await sheet(page).getByRole("button", { name: "Falar de novo" }).click();
    await page.clock.runFor(100);
    await expect(sheet(page).getByText("Wash the dishes · anteontem", { exact: true })).toBeVisible();
    expect(completions(fakeApi)).toHaveLength(0);
    await expect(sheet(page).getByText(/^Aplica em \d s$/).first()).toBeVisible();
  });

  test("a Chore always needs Apply, and no timer runs", async ({ page, baseURL, fakeApi }) => {
    await page.clock.install({ time: new Date("2030-01-15T10:30:00-03:00") });
    await fakeRecognition(page);
    await launchApp(page, baseURL!);
    await page.getByRole("button", { name: "Comando de voz" }).click();
    await expect(sheet(page).getByText("Criar ou editar um Afazer sempre pede confirmação.")).toBeVisible();
    await expect(sheet(page).getByRole("progressbar")).toHaveCount(0);
    await page.clock.runFor(10_000);
    expect(fakeApi.requests.filter((r) => r.method === "POST" && r.path === "/home/chores")).toHaveLength(0);
  });

  test("a partial answer needs Apply, and no timer runs", async ({ page, baseURL, fakeApi }) => {
    await page.clock.install({ time: new Date("2030-01-15T10:30:00-03:00") });
    await fakeRecognition(page, "partial");
    await launchApp(page, baseURL!);
    await page.getByRole("button", { name: "Comando de voz" }).click();
    await expect(sheet(page).getByText("Não entendi parte da frase. Confira antes de aplicar.")).toBeVisible();
    await expect(sheet(page).getByRole("progressbar")).toHaveCount(0);
    await page.clock.runFor(10_000);
    expect(completions(fakeApi)).toHaveLength(0);
  });

  test("with Confirm voice actions on, Confirm is the only way", async ({ page, baseURL, fakeApi }) => {
    await page.addInitScript(() => localStorage.setItem("homeowner.voiceConfirm", "on"));
    await page.clock.install({ time: new Date("2030-01-15T10:30:00-03:00") });
    await fakeRecognition(page, "i did the dishes yesterday");
    await launchApp(page, baseURL!);
    await page.getByRole("button", { name: "Comando de voz" }).click();
    await expect(sheet(page).getByText("Você pediu para confirmar antes de aplicar.")).toBeVisible();
    await expect(sheet(page).getByRole("progressbar")).toHaveCount(0);
    await page.clock.runFor(10_000);
    expect(completions(fakeApi)).toHaveLength(0);
    await sheet(page).getByRole("button", { name: "Aplicar · 1" }).click();
    await expect(sheet(page).getByText("Feito: 1.", { exact: false })).toBeVisible();
  });

  test("the switch on Eu turns it on for this device, and keeps it after a reload", async ({ page, baseURL }) => {
    await fakeRecognition(page);
    await launchApp(page, baseURL!);
    await page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Eu", exact: true }).click();
    const toggle = page.getByRole("switch", { name: "Confirmar comandos de voz" });
    await expect(page.getByText("Sem contagem: nada muda até você tocar em Aplicar.")).toBeVisible();
    await expect(toggle).not.toBeChecked();
    await toggle.click();
    await expect(toggle).toBeChecked();
    await expect(toggle).toBeFocused();
    await page.reload();
    await expect(page.getByRole("switch", { name: "Confirmar comandos de voz" })).toBeChecked();
  });
});
