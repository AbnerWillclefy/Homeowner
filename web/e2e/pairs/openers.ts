import type { Locator, Page, Route } from "@playwright/test";
import { ptBR } from "../../src/shared/i18n/catalogs/pt-BR";
import { CONFIRMATION_CODE } from "../mocks/cognito";
import type { State } from "./screens";

// Each opener takes the loaded screen to its state, by role and by the pt-BR catalog's own words, so a reworded
// button follows the catalog. No `expect` here: screens.test.ts imports this file under Vitest, not Playwright.

// A Bedrock Dialog is an alertdialog; a Sheet is a dialog.
const dialog = (page: Page) => page.getByRole("dialog").or(page.getByRole("alertdialog"));
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" });

/** Runs in the page. Resolves once the open dialog's box is the same on three frames in a row and its finite animations are over. */
async function settle(): Promise<void> {
  const selector = "[data-slot=sheet], [data-slot=dialog], [role=dialog]";
  const open = () => [...document.querySelectorAll(selector)].filter((el) => el.getClientRects().length > 0).at(-1);
  const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  const key = (el: Element | undefined) => {
    const r = el?.getBoundingClientRect();
    return r ? `${r.x},${r.y},${r.width},${r.height}` : "";
  };
  // performance.now(), not Date.now(): the pairs clock is fixed with page.clock, which freezes Date.now().
  const start = performance.now();
  let last = "";
  let equal = 0;
  while (equal < 2) {
    if (performance.now() - start > 5000) throw new Error("the dialog did not stop moving in 5s");
    await frame();
    const el = open();
    // A spinner repeats forever, so only animations with an end count.
    const running = (el?.getAnimations({ subtree: true }) ?? []).some((a) => a.playState === "running" && Number.isFinite(a.effect?.getComputedTiming().endTime));
    const now = key(el);
    equal = now !== "" && now === last && !running ? equal + 1 : 0;
    last = now;
  }
}

/** A dialog or Sheet is visible from the first frame of its slide-in: wait for it to stop, so the pair shows its fields. */
async function opened(page: Page): Promise<void> {
  await dialog(page).last().waitFor({ state: "visible" });
  await page.evaluate(settle);
}

/** The Invite link's dialog, and its "join" button: the one way to the rating page and the start choice. */
async function join(page: Page): Promise<void> {
  await button(page, ptBR["invite.leave.confirm"]).click();
  await page.getByRole("heading", { name: ptBR["invite.rating.heading"] }).waitFor();
}

/** The join prompt settled under `heading`, so a pair cannot shoot another of its states. */
const joinPrompt = (heading: string) => async (page: Page) => {
  await dialog(page).getByRole("heading", { name: heading }).waitFor();
  await opened(page);
};

/** The join prompt under `heading`, with the accept answered by `answer` and `submit` tapped, then `waiting` for what that shows. */
const joinAnswered = (heading: string, submit: string, answer: (route: Route) => unknown, waiting: (page: Page) => Locator) => async (page: Page) => {
  await joinPrompt(heading)(page);
  await page.route("**/invites/abc123/accept", (route) => void answer(route));
  await button(page, submit).click();
  await waiting(page).waitFor();
  await opened(page);
};

const refused = (status: number, error: string) => (route: Route) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify({ error }) });
const lost = (route: Route) => route.abort("internetdisconnected");
/** Never answers, so the request stays in flight for the shot. */
const unanswered = () => {};

const ready = (answer: (route: Route) => unknown, waiting: (page: Page) => Locator) => joinAnswered(ptBR["invite.join.heading"], ptBR["invite.join.submit"], answer, waiting);
const warning = (answer: (route: Route) => unknown, waiting: (page: Page) => Locator) => joinAnswered(ptBR["invite.leave.heading"], ptBR["invite.leave.confirm"], answer, waiting);
const dead = (status: number, error: string) => ready(refused(status, error), (page) => page.getByRole("heading", { name: ptBR["invite.dead.heading"] }));
const alert = (page: Page) => dialog(page).getByRole("alert");

/** The create fields as NoHome.dc.html fills them: the name typed. */
const fillName = (page: Page) => page.getByRole("textbox", { name: ptBR["home.name.label"] }).fill("Nosso lar");

/** Sair deste lar, confirmed: the no-Home screen with its line, as the artboard's create view is filled. */
async function leftHome(page: Page): Promise<void> {
  await button(page, new RegExp(`^${ptBR["home.leave.open"]}`)).click();
  await dialog(page).getByRole("button", { name: ptBR["home.leave.confirm"], exact: true }).click();
  await page.getByRole("heading", { name: ptBR["noHome.heading"] }).waitFor();
  await fillName(page);
}

/** A row of Me: the button named by its title (a second line can follow), which opens its Sheet. */
const row = (title: string) => async (page: Page) => {
  await page.getByRole("button", { name: new RegExp(`^${title}\\b`) }).click();
  await opened(page);
};

/** The nickname field with this typed, and the pointer away so no hover shows. */
const typed = (value: string) => async (page: Page) => {
  await page.getByRole("textbox", { name: ptBR["nickname.field"] }).fill(value);
  await page.mouse.move(0, 0);
};

/** The Histórico Sheet from its row on Home, once its first entries (or its empty state) are in. */
async function openHistory(page: Page): Promise<void> {
  await button(page, new RegExp(`^${ptBR["history.title"]}`)).click();
  await dialog(page).getByRole("listitem").or(dialog(page).getByText(ptBR["history.empty.title"])).first().waitFor();
  await opened(page);
}

/** Ana's open Task in "Dos outros": its row opens the Task's Sheet. */
async function openOthersTask(page: Page): Promise<void> {
  await page.getByRole("listitem").filter({ hasText: "Lavar a louça" }).getByRole("button").first().click();
  await opened(page);
}

/** The Task's ⋯ menu, and its "Registrar conclusão": the Sheet's "Quem fez?" step. */
async function openWhoDidIt(page: Page): Promise<void> {
  await openOthersTask(page);
  await page.getByRole("button", { name: new RegExp(`^${ptBR["dayplan.task.menu"].split("{")[0]}`) }).click();
  await page.getByRole("menuitem", { name: ptBR["dayplan.action.markDone"], exact: true }).click();
  await dialog(page).getByRole("heading", { name: ptBR["dayplan.markDone.who"] }).waitFor();
  await opened(page);
}

/** "Salvar" in "Quem fez?": back on the Task's step, with what happened in the footer. */
async function saveWhoDidIt(page: Page): Promise<void> {
  await button(page, ptBR["dayplan.markDone.save"]).click();
  await dialog(page).getByRole("heading", { name: "Lavar a louça" }).waitFor();
  await opened(page);
}

const completion = (choreId: string, choreName: string) => ({ kind: "record", choreId, choreName, on: "2030-01-15", people: [["resident-1"]] });
/** VoiceSheet.dc.html's main sentence and its three actions. */
const SPOKEN = "Dobrei a roupa e lavei a louça, e não vou tirar o lixo hoje.";
const THREE = [
  completion("roupa", "Dobrar a roupa"),
  completion("louca", "Lavar a louça"),
  { kind: "refuse", taskId: "task-lixo", choreName: "Tirar o lixo", request: { method: "POST", path: "/home/tasks/task-lixo/refuse" } },
];

/** Opens the voice Sheet with a microphone that hears `words` at once, or fails with the browser's `error`. The page's own recognition hears nothing. */
async function speak(page: Page, heard: { words: string } | { error: string }): Promise<void> {
  await page.evaluate((said) => {
    class Heard {
      lang = "";
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        setTimeout(() => {
          if ("error" in said) return this.onerror?.(said);
          this.onresult?.({ results: [[{ transcript: said.words }]] });
          this.onend?.();
        });
      }
      stop() {}
      abort() {}
    }
    Object.assign(window, { SpeechRecognition: Heard, webkitSpeechRecognition: Heard });
  }, heard);
  await button(page, ptBR["voice.mic"]).click();
}

/** Answers the next interpret calls, as the API would. */
const answer = (page: Page, status: number, body: unknown) =>
  page.route("**/home/voice/interpret", (route) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) }));

/** The voice Sheet's reply to `words`: these actions, with the footer's "Falar de novo" in. */
const replied = (words: string, actions: unknown[], extra: { status?: string; notUnderstood?: string[] } = {}) => async (page: Page) => {
  await answer(page, 200, { status: "ok", actions, remaining: 4, ...extra });
  await speak(page, { words });
  await button(page, ptBR["voice.again"]).waitFor();
  await opened(page);
};

/** "Aplicar agora · 3": the countdown is running, so the button says now. */
const apply = (page: Page) => button(page, ptBR["voice.now"].replace("{count}", "3")).click();

/** Holds the time the countdown reads (`performance.now`) where it stands, so every shot shows the same seconds and nothing is ever applied. The page's other timers keep running, which axe and the shot need. */
const freeze = (page: Page) =>
  page.evaluate(() => {
    const now = performance.now();
    performance.now = () => now;
  });

const record = (choreId: string, choreName: string, on: string, people: string[][], extra: object = {}) => ({ kind: "record", choreId, choreName, on, people, heldBy: [], alreadyRecorded: false, ...extra });
const TODAY_ISO = "2030-01-15";
const YESTERDAY = "2030-01-14";

/** A reply with the countdown running, frozen. */
const counting = (words: string, actions: unknown[]) => async (page: Page) => {
  await replied(words, actions)(page);
  await freeze(page);
};

/** The Corrigir conclusão Sheet of one entry of the open Histórico. */
async function openEdit(page: Page, chore: string): Promise<void> {
  await dialog(page).getByRole("button", { name: new RegExp(`^${chore}`) }).click();
  await dialog(page).getByRole("dialog", { name: ptBR["completion.edit.title"] }).or(page.getByRole("dialog", { name: ptBR["completion.edit.title"] })).waitFor();
  await opened(page);
}

/** The Afazer filter set to one Chore of the household. */
async function choreFilter(page: Page): Promise<void> {
  await dialog(page).getByRole("combobox", { name: ptBR["history.filter.chore"] }).click();
  await page.getByRole("option", { name: "Lavar a louça" }).click();
}

/** The Catalog page's counter that adds one: named by the catalog, as the screen reader hears it. */
const more = (page: Page, label: string) => button(page, ptBR["catalog.counter.more"].replace("{label}", label));

/** Answers a request of the app with `status` and `body`. */
const reply = (page: Page, url: string, status: number, body: unknown) =>
  page.route(url, (route) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) }));

/** The questions with "Sugerir afazeres" pressed, then `waiting` for what the press shows. */
async function suggested(page: Page, waiting: string): Promise<void> {
  await button(page, ptBR["catalog.questions.submit"]).click();
  await page.getByText(waiting).waitFor();
}

/** A suggested Chore of the review: one plain row (no demands, so its caption stays one line). */
const proposal = (catalogId: string, category: string, intervalDays: number, baseEffort: number, instance: number | null = null) => ({
  catalogId,
  instance,
  name: catalogId,
  category,
  demands: [],
  baseEffort,
  importance: "normal",
  people: 1,
  intervalDays,
  allowedWeekdays: [0, 1, 2, 3, 4, 5, 6],
  buildsUp: false,
});

/** The CatalogReview artboard's groups and rows (the fake Home already has 3 of the 7, louça, roupa de cama and caixa de areia, which start unchecked, as the artboard draws them): 3 in Cozinha, 2 in Banheiro, 1 in Quarto, 1 in Animais de estimação. */
const ARTBOARD_PROPOSALS = [
  proposal("wash_dishes", "kitchen", 1, 2),
  proposal("clean_fridge", "kitchen", 3, 3),
  proposal("clean_oven", "kitchen", 30, 4),
  proposal("clean_bathroom", "bathroom", 7, 2, 1),
  proposal("clean_bathroom", "bathroom", 7, 4, 2),
  proposal("change_bed_linen", "bedroom", 7, 3),
  proposal("clean_litter_box", "pets", 2, 2),
];

/** The questions answered as they open, then the review of the artboard's suggested Chores. */
async function review(page: Page): Promise<void> {
  await reply(page, "**/catalog/proposals", 200, { proposals: ARTBOARD_PROPOSALS });
  await button(page, ptBR["catalog.questions.submit"]).click();
  await page.getByRole("heading", { level: 1, name: ptBR["catalog.review.heading"] }).waitFor();
}

/** "Adicionar N afazeres", pressed. */
const add = (page: Page) => button(page, /^Adicionar \d+ afazeres$/).click();

/** The review page, with `POST /home/chores` answered by `respond`, then "Adicionar" and `waiting` for what it shows. */
const saved = (respond: (page: Page) => Promise<unknown>, waiting: string | RegExp, recheck?: string) => async (page: Page) => {
  await review(page);
  if (recheck) await page.getByRole("checkbox", { name: new RegExp(recheck) }).check();
  await respond(page);
  await add(page);
  await page.getByText(waiting).first().waitFor();
};

/** Answers only the writes of Chores: the list's own reads go on to the fake. */
const choreWrites = (page: Page, respond: (count: number) => { status: number; body: unknown } | null) => {
  let count = 0;
  return page.route("**/home/chores", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const answered = respond(++count);
    return answered ? route.fulfill({ status: answered.status, contentType: "application/json", body: JSON.stringify(answered.body) }) : route.fallback();
  });
};

const REFUSED = { status: 400, body: { error: "invalid", fields: { baseEffort: "out_of_range" } } };

/** Saves a period through the Ausência Sheet, which closes on Salvar. */
function awayThrough(from: string, to: string): (page: Page) => Promise<void> {
  return async (page) => {
    await row(ptBR["away.title"])(page);
    await page.getByLabel(ptBR["away.from"], { exact: true }).fill(from);
    await page.getByLabel(ptBR["away.to"], { exact: true }).fill(to);
    await button(page, ptBR["away.save"]).click();
    await dialog(page).waitFor({ state: "hidden" });
    await page.locator("[data-slot=scrim]").waitFor({ state: "detached" });
    await page.mouse.move(0, 0);
  };
}

/** The Ausência Sheet opened over a saved period, with the pointer away. */
const awayReopened = (from: string, to: string) => async (page: Page) => {
  await awayThrough(from, to)(page);
  await row(ptBR["away.title"])(page);
  await page.mouse.move(0, 0);
};

/** Saves a period first, as the artboard draws these views over one (its Remover shows), then opens the Sheet and sends Salvar to the answer `answer` gives, until `then` shows. */
const awaySent = (answer: (route: Route) => unknown, then: (page: Page) => Locator) => async (page: Page) => {
  await awayThrough("2030-01-20", "2030-01-30")(page);
  await page.route("**/me/away", (route) => (route.request().method() === "PUT" ? answer(route) : route.fallback()));
  await row(ptBR["away.title"])(page);
  await button(page, ptBR["away.save"]).click();
  await then(page).waitFor();
  await page.mouse.move(0, 0);
};

export const OPENERS: Record<State, (page: Page) => Promise<void>> = {
  // "Pegar" of the pool's first row, then the Task shows among yours.
  take: async (page) => {
    await page.getByRole("button", { name: ptBR["dayplan.action.take"], exact: false }).first().click();
    await page.getByRole("heading", { name: "Regar as plantas", level: 3 }).first().waitFor();
  },
  // The Task cards' name buttons are the h3's buttons; the first card is the first of your own Tasks.
  task: async (page) => {
    await page.locator("article h3 button").first().click();
    await opened(page);
  },
  // The ⋯ menu open, as the artboard draws it.
  "other-menu": async (page) => {
    await openOthersTask(page);
    await page.getByRole("button", { name: new RegExp(`^${ptBR["dayplan.task.menu"].split("{")[0]}`) }).click();
    // The open menu hides the Sheet behind it from the accessibility tree, so `opened` cannot see the dialog: wait for the item, then for the Sheet to stop.
    await page.getByRole("menuitem", { name: ptBR["dayplan.action.markDone"], exact: true }).waitFor();
    await page.evaluate(settle);
  },
  "other-picker": openWhoDidIt,
  // Bia is unchecked: one of the two the Chore takes, so Salvar waits and says so.
  "other-picker-blocked": async (page) => {
    await openWhoDidIt(page);
    await dialog(page).getByRole("checkbox", { name: /^Bia/ }).click();
    await dialog(page).getByText(ptBR["dayplan.markDone.more"].replace("{n}", "1")).waitFor();
    await opened(page);
  },
  "other-done": async (page) => {
    await openWhoDidIt(page);
    await saveWhoDidIt(page);
  },
  // The record route answers already_recorded, as when someone else got there first.
  "other-error": async (page) => {
    await page.route("**/home/chores/*/completions", (route) => route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "already_recorded" }) }));
    await openWhoDidIt(page);
    await saveWhoDidIt(page);
  },
  // The dismiss is never answered, so the card stays in its busy state.
  "insight-dismissing": async (page) => {
    await page.route("**/home/insights/*/dismiss", () => {});
    await page.getByRole("button", { name: /^Dispensar o resumo da semana/ }).click();
    await page.getByRole("status", { name: ptBR["insight.dismissing"] }).waitFor();
  },
  "insight-failed": async (page) => {
    await page.route("**/home/insights/*/dismiss", (route) => route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "internal" }) }));
    await page.getByRole("button", { name: /^Dispensar o resumo da semana/ }).click();
    await page.getByRole("alert").filter({ hasText: ptBR["insight.failed"] }).waitFor();
  },
  "tier-sheet": async (page) => {
    await button(page, /^Nível /).click();
    await opened(page);
  },
  // The moment opens by itself on launch: the opener only waits for it to settle.
  "rank-up": async (page) => {
    await opened(page);
  },
  voice: async (page) => {
    await button(page, ptBR["voice.mic"]).click();
    await opened(page);
  },
  "voice-interpreting": async (page) => {
    await page.route("**/home/voice/interpret", () => {}); // never answered
    await speak(page, { words: SPOKEN });
    await dialog(page).getByText(SPOKEN).waitFor();
    await opened(page);
  },
  "voice-running": counting(SPOKEN, THREE),
  "voice-paused": async (page) => {
    await replied(SPOKEN, THREE)(page);
    await dialog(page).getByText("Dobrar a roupa", { exact: false }).first().click();
    await button(page, ptBR["voice.resume"]).waitFor();
    await page.mouse.move(0, 0);
    await opened(page);
  },
  "voice-stopped": async (page) => {
    await replied(SPOKEN, THREE)(page);
    await button(page, ptBR["voice.cancel"]).click();
    await dialog(page).getByText(ptBR["voice.timer.stoppedNote"]).waitFor();
    await opened(page);
  },
  "voice-confirm-setting": async (page) => {
    await page.evaluate(() => localStorage.setItem("homeowner.voiceConfirm", "on"));
    await replied(SPOKEN, THREE)(page);
  },
  "voice-pick-chore": replied("Lavei a roupa.", [
    { kind: "choice", candidates: [record("lavar", "Lavar a roupa", TODAY_ISO, [["resident-1"]], { lastDone: "2030-01-12" }), record("louca", "Lavar a louça", TODAY_ISO, [["resident-1"]], { lastDone: "2030-01-14" })] },
  ]),
  "voice-pick-task": replied("Limpei o banheiro.", [
    {
      kind: "choice",
      candidates: [
        { kind: "refuse", taskId: "task-hoje", choreName: "Limpar o banheiro", openedOn: TODAY_ISO },
        { kind: "refuse", taskId: "task-antes", choreName: "Limpar o banheiro", openedOn: "2030-01-13" },
      ],
    },
  ]),
  "voice-partial": replied("Dobrei a roupa e passei a cozinha inteira.", [record("roupa", "Dobrar a roupa", TODAY_ISO, [["resident-1"]])], { status: "partial", notUnderstood: ["passei a cozinha inteira"] }),
  "voice-pick-person": replied("Passei o aspirador com alguém.", [record("aspirar", "Aspirar a sala", TODAY_ISO, [["resident-1", "resident-2"]])]),
  "voice-recorded": counting("Dobrei a roupa e lavei a louça.", [record("roupa", "Dobrar a roupa", TODAY_ISO, [["resident-1"]]), record("louca", "Lavar a louça", YESTERDAY, [["resident-1"]], { alreadyRecorded: true })]),
  "voice-past-day": counting("Ontem eu dobrei a roupa.", [record("roupa", "Dobrar a roupa", YESTERDAY, [["resident-1"]])]),
  "voice-held-by": counting("Limpei a caixa de areia.", [record("areia", "Limpar a caixa de areia", TODAY_ISO, [["resident-1"]], { heldBy: ["resident-2"] })]),
  "voice-others": counting("A Ana regou as plantas.", [record("plantas", "Regar as plantas", TODAY_ISO, [["resident-2"]])]),
  "voice-together": counting("Anteontem a Ana e o Abner limparam a caixa de areia, que estava com a Ana.", [record("areia", "Limpar a caixa de areia", "2030-01-13", [["resident-2"], ["resident-1"]], { heldBy: ["resident-2"] })]),
  "voice-chore": replied("Cria o Afazer regar as plantas, toda semana.", [
    {
      kind: "create_chore",
      choreName: "Regar as plantas",
      request: { method: "POST", path: "/home/chores", body: { name: "Regar as plantas", category: "outdoor", demands: [], baseEffort: 2, importance: "normal", people: 1, intervalDays: 7, allowedWeekdays: [], buildsUp: false } },
    },
  ]),
  "voice-applying": async (page) => {
    await replied(SPOKEN, THREE)(page);
    await page.route("**/home/chores/*/completions", () => {}); // never answered
    await apply(page);
    await button(page, ptBR["voice.applying"]).waitFor();
    await opened(page);
  },
  // The second is refused, so the card shows a done row, a failed one with its reason and a done one.
  "voice-results": async (page) => {
    await replied(SPOKEN, THREE)(page);
    await page.route("**/home/chores/louca/completions", (route) => route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "before_last_completion" }) }));
    await apply(page);
    await dialog(page).getByText(ptBR["voice.results.restart"]).waitFor();
    await page.mouse.move(0, 0); // off "Fechar", which took the place of "Aplicar"
    await opened(page);
  },
  "voice-error-model": async (page) => {
    await answer(page, 504, { error: "timeout" });
    await speak(page, { words: SPOKEN });
    await dialog(page).getByText(ptBR["voice.failed"]).waitFor();
    await opened(page);
  },
  "voice-error-limit": async (page) => {
    await answer(page, 429, { error: "voice_daily_limit" });
    await speak(page, { words: SPOKEN });
    await dialog(page).getByText(ptBR["voice.limit"]).waitFor();
    await opened(page);
  },
  "voice-error-device": async (page) => {
    await speak(page, { error: "not-allowed" });
    await dialog(page).getByText(ptBR["voice.permission"]).waitFor();
    await opened(page);
  },
  "invite-rating": join,
  "join-ready": joinPrompt(ptBR["invite.join.heading"]),
  "join-loading": joinPrompt(ptBR["invite.join.loading"]),
  "join-load-failed": joinPrompt(ptBR["invite.join.loadFailed"]),
  "join-signed-out": async (page) => {
    await joinPrompt(ptBR["invite.join.loadFailed"])(page);
    await page.evaluate(() => localStorage.clear());
    await button(page, ptBR["invite.failure.retry"]).click();
    await joinPrompt(ptBR["invite.failure.notSignedInTitle"])(page);
  },
  "join-ready-failed": ready(lost, alert),
  "join-joining": ready(unanswered, (page) => button(page, ptBR["invite.join.pending"])),
  "join-dead-not-found": dead(404, "not found"),
  "join-dead-used": dead(410, "used"),
  "join-dead-expired": dead(410, "expired"),
  "join-warning": joinPrompt(ptBR["invite.leave.heading"]),
  "join-warning-failed": warning(refused(500, "internal error"), alert),
  "join-warning-joining": warning(unanswered, (page) => button(page, ptBR["invite.leave.pending"])),
  "start-choice": async (page) => {
    await join(page);
    await button(page, ptBR["invite.rating.done"]).click();
    await dialog(page).getByRole("heading", { name: ptBR["startChoice.heading"] }).waitFor();
  },
  leave: async (page) => {
    await button(page, new RegExp(`^${ptBR["home.leave.open"]}`)).click();
    await opened(page);
  },
  left: leftHome,
  "left-join": async (page) => {
    await leftHome(page);
    await page.getByRole("radio", { name: new RegExp(`^${ptBR["onboarding.home.join"]}`) }).check({ force: true });
  },
  // The create never answers, so Continue stays on "Criando…".
  "left-busy": async (page) => {
    await page.route(/\/home$/, (route) => (route.request().method() === "POST" ? undefined : route.fallback()));
    await leftHome(page);
    await button(page, ptBR["onboarding.next"]).click();
    await button(page, ptBR["noHome.creating"]).waitFor();
  },
  "left-error": async (page) => {
    await page.route(/\/home$/, (route) => (route.request().method() === "POST" ? route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "internal error" }) }) : route.fallback()));
    await leftHome(page);
    await button(page, ptBR["onboarding.next"]).click();
    await button(page, ptBR["onboarding.retry"]).waitFor();
  },
  "no-home-filled": fillName,
  "me-baseline": row(ptBR["profile.baseline.heading"]),
  "me-preferences": row(ptBR["profile.preferences.heading"]),
  "me-restrictions": row(ptBR["profile.restrictions.heading"]),
  "me-appearance": row(ptBR["settings.appearanceLanguage.label"]),
  "me-insight-read": async (page) => {
    await page.getByRole("button", { name: /^17 a 23 de nov\./ }).click();
    await opened(page);
  },
  "me-account": row(ptBR["me.account.title"]),
  "me-voice-confirm": async (page) => {
    await page.getByRole("switch", { name: ptBR["settings.voiceConfirm.label"] }).click();
    await page.mouse.move(0, 0);
  },
  // The fake Home's today is 2030-01-15 (see the "Quem fez saiu do lar" Completion in data.ts).
  "me-away-upcoming": awayThrough("2030-01-20", "2030-01-30"),
  "me-away-current": awayThrough("2030-01-15", "2030-01-25"),
  "me-away-none": async (page) => {
    await row(ptBR["away.title"])(page);
    await page.mouse.move(0, 0);
  },
  "me-away-scheduled": awayReopened("2030-01-20", "2030-01-30"),
  "me-away-current-sheet": awayReopened("2030-01-15", "2030-01-25"),
  "me-away-saving": awaySent(unanswered, (page) => button(page, ptBR["away.saving"])),
  "me-away-offline": async (page) => {
    await awayReopened("2030-01-20", "2030-01-30")(page);
    await page.context().setOffline(true);
    await dialog(page).getByRole("status").getByText(ptBR["away.offline"]).waitFor();
    await page.mouse.move(0, 0);
  },
  "me-away-failed": awaySent(lost, (page) => dialog(page).getByRole("alert").getByText(ptBR["away.saveFailed"])),
  "me-away-end-before-start": async (page) => {
    await awayThrough("2030-01-20", "2030-01-30")(page);
    await page.route("**/me/away", (route) => (route.request().method() === "PUT" ? refused(409, "away_end_before_start")(route) : route.fallback()));
    await row(ptBR["away.title"])(page);
    await page.getByLabel(ptBR["away.from"], { exact: true }).fill("2030-01-25");
    await page.getByLabel(ptBR["away.to"], { exact: true }).fill("2030-01-20");
    await button(page, ptBR["away.save"]).click();
    await dialog(page).getByRole("alert").getByText(ptBR["away.error.endBeforeStart"]).waitFor();
    await page.mouse.move(0, 0);
  },
  "me-away-start-in-past": awaySent(refused(409, "away_start_in_past"), (page) => dialog(page).getByRole("alert").getByText(ptBR["away.error.startInPast"])),
  "invite-sheet": async (page) => {
    await button(page, new RegExp(`^${ptBR["invite.share.heading"]}`)).click();
    await opened(page);
  },
  "home-settings": async (page) => {
    await button(page, new RegExp(`^${ptBR["home.settings.card.title"]}`)).click();
    await opened(page);
  },
  "home-history": openHistory,
  "home-history-chore": async (page) => {
    await openHistory(page);
    await choreFilter(page);
    await opened(page);
  },
  "home-history-filtered-empty": async (page) => {
    await openHistory(page);
    await choreFilter(page);
    await dialog(page).getByRole("group", { name: ptBR["history.filter.categories"] }).getByRole("button", { name: "Lixo" }).click();
    await dialog(page).getByText(ptBR["history.noResults.title"]).waitFor();
    await opened(page);
  },
  "edit-completion": async (page) => {
    await openHistory(page);
    await openEdit(page, "Regar as plantas");
  },
  // Ana is unchecked, so one of the two is picked, and Salvar says so in the Sheet.
  "edit-completion-pair": async (page) => {
    await openHistory(page);
    await openEdit(page, "Lavar a louça");
    await page.getByRole("checkbox", { name: "Ana" }).click();
    await button(page, ptBR["completion.edit.save"]).click();
    await page.getByText(ptBR["completion.edit.choose.two"]).waitFor();
    await opened(page);
  },
  // Ana did the plants, not Abner: saved, the Sheet closes and the Toast offers Desfazer over the Histórico.
  "history-toast": async (page) => {
    await openHistory(page);
    await openEdit(page, "Regar as plantas");
    await page.getByRole("radio", { name: "Ana" }).check({ force: true });
    await button(page, ptBR["completion.edit.save"]).click();
    const title = page.locator('[data-slot="toast"]').getByText(ptBR["completion.edit.undo.title"]);
    await title.waitFor();
    // Hovering pauses the Toast's 3s timer, so it is still there when the shot is taken.
    await title.hover();
    await opened(page);
  },
  "go-offline": async (page) => {
    await page.context().setOffline(true);
    await page.getByText(/^Sem conexão/).waitFor();
  },
  // Opts out from the form, which returns to the ranking and says so in a Toast.
  "ranking-left": async (page) => {
    await page.getByRole("link", { name: ptBR["ranking.manage"] }).click();
    await button(page, ptBR["nickname.leave"]).click();
    await page.getByRole("heading", { name: ptBR["ranking.invite.title"] }).waitFor();
    await page.locator('[data-slot="toast"]').getByText(ptBR["ranking.left"]).waitFor();
  },
  "nickname-optin": typed("LavaTudo"),
  "nickname-short": typed("Ab"),
  "nickname-long": typed("NomeDeVinteLetras_0123"),
  "nickname-chars": async (page) => {
    await typed("Abner\u0007")(page);
    await button(page, ptBR["nickname.join"]).click();
    await page.getByRole("alert").getByText(ptBR["nickname.error.invalid"]).waitFor();
  },
  "nickname-taken": async (page) => {
    await typed("Marina")(page);
    await button(page, ptBR["nickname.join"]).click();
    await page.getByRole("alert").getByText(ptBR["nickname.error.taken"]).waitFor();
  },
  "nickname-offline": async (page) => {
    await typed("LavaTudo")(page);
    await page.context().setOffline(true);
    await page.getByRole("status").getByText(ptBR["nickname.offline"]).waitFor();
  },
  // The write never answers, so the form stays on "Salvando…".
  "nickname-saving": async (page) => {
    await page.route("**/me/nickname", () => {});
    await typed("LavaTudo")(page);
    await button(page, ptBR["nickname.join"]).click();
    await button(page, ptBR["nickname.saving"]).waitFor();
  },
  // The e-mail travels in the router's history state from the sign-up step; set it as the router would.
  // The artboard is step 2 mid-typing: the code in, a password meeting some rules on the checklist, no error yet.
  "forgot-code": async (page) => {
    await page.getByLabel(ptBR["signIn.emailLabel"]).fill("ana@example.test");
    await button(page, ptBR["forgot.send"]).click();
    await page.getByLabel(ptBR["confirm.codeLabel"]).fill("193027");
    await page.getByLabel(ptBR["forgot.newPasswordLabel"], { exact: true }).fill("casa");
  },
  // The Catalog is a page: each opener waits for the words its state shows, not for a dialog.
  "catalog-questions-offline": async (page) => {
    await page.route("**/catalog/proposals", (route) => route.abort("internetdisconnected"));
    await suggested(page, ptBR["catalog.questions.offline"]);
  },
  "catalog-questions-error": async (page) => {
    await reply(page, "**/catalog/proposals", 500, { error: "internal error" });
    await suggested(page, ptBR["catalog.questions.error"]);
  },
  "catalog-questions-invalid": async (page) => {
    await reply(page, "**/catalog/proposals", 400, { fields: { "rooms.kitchens": "out_of_range", "collection.trash": "invalid" } });
    await suggested(page, ptBR["catalog.questions.invalid"]);
  },
  // A suggestion unchecked, back to the questions, one more bedroom, and suggest again: the answers changed over a changed list.
  "catalog-questions-confirm": async (page) => {
    await review(page);
    await page.getByRole("checkbox").first().click();
    await button(page, ptBR["catalog.review.back"]).click();
    await more(page, ptBR["catalog.rooms.bedrooms"]).click();
    await button(page, ptBR["catalog.questions.submit"]).click();
    await opened(page);
  },
  "catalog-review": review,
  "catalog-review-saved": saved(async () => {}, /adicionados\. Ver lista$/),
  "catalog-review-offline": saved((page) => page.route("**/home/chores", (route) => (route.request().method() === "POST" ? route.abort("internetdisconnected") : route.fallback())), ptBR["catalog.save.offline"]),
  "catalog-review-error": saved((page) => choreWrites(page, () => ({ status: 500, body: { error: "internal error" } })), ptBR["catalog.save.error"]),
  // As the artboard: the bed linen, already in the list, is checked again; the first 2 save, the 3rd (the first bathroom) is refused and the rest fail; the page keeps those 3, checked, with the reason on the refused one.
  "catalog-review-partial": saved((page) => choreWrites(page, (n) => (n <= 2 ? null : n === 3 ? REFUSED : { status: 500, body: { error: "internal error" } })), /^Adicionamos 2\./, "roupa de cama"),
  "catalog-review-refused": saved((page) => choreWrites(page, () => REFUSED), ptBR["catalog.save.refused"]),
  "catalog-review-empty": async (page) => {
    await reply(page, "**/catalog/proposals", 200, { proposals: [] });
    await button(page, ptBR["catalog.questions.submit"]).click();
    await page.getByText(ptBR["catalog.review.empty"]).waitFor();
  },
  // The Cognito fake knows only users that signed up, so go through the form: sign up, then confirm with the fake's code.
  "confirm-done": async (page) => {
    await page.getByLabel(ptBR["signUp.emailLabel"]).fill("ana@example.test");
    await page.getByLabel(ptBR["signUp.passwordLabel"], { exact: true }).fill("Casalimpa7x1");
    await button(page, ptBR["signUp.submit"]).click();
    await page.getByLabel(ptBR["confirm.codeLabel"]).fill(CONFIRMATION_CODE);
    await button(page, ptBR["confirm.submit"]).click();
    await page.getByRole("heading", { level: 1, name: ptBR["confirm.done.heading"] }).waitFor();
  },
  "confirm-email": async (page) => {
    await page.evaluate(() => {
      const state = { usr: { email: "ana@example.test" }, key: "pairs", idx: 1 };
      history.pushState(state, "", "/confirm");
      dispatchEvent(new PopStateEvent("popstate", { state }));
    });
    await page.getByRole("heading", { level: 1 }).waitFor();
  },
};
