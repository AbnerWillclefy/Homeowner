// Which artboard of docs/design/homeowner/ shows which screen of the app, and which artboards a change selects.
// Plain data and pure functions, so Vitest can check them (screens.test.ts) without a browser.

/** The world a screen is shot in: the fake state it starts from and what is done around the first load. */
export type Data =
  | "default" // a Resident with a planned day
  | "rescue" // one long-overdue Task alone (Main's rescue view), and a pool Task that waits for a better day
  | "rest" // Energy 0: nothing proposed, a rest day
  | "empty" // Energy above 0 and nothing proposed
  | "before" // the Allocation has not run yet today
  | "done" // every Task of the plan is done
  | "no-chores" // a Home with no Chores
  | "insights-empty" // a Resident with no weekly insight yet
  | "insights-error" // GET /home/insights fails
  | "insights-loading" // GET /home/insights is held, and the shot is taken before it is released
  | "no-history" // a Home that completed nothing yet
  | "two-people" // Lavar a louça takes two people and was done by Ana and Abner today
  | "other-task" // Ana holds Lavar a louça, and Bia is the third Resident of the Home (TaskSheet's "other" views)
  | "other-task-two" // Lavar a louça takes two people and Ana and Bia hold it
  | "loading" // GET /boot fails and the day-plan read is held, and the shot is taken before it is released
  | "offline" // the network goes away and a refocus reads the plan again, which fails
  | "insight" // Today with this week's insight (TodayInsight's full-length pt-BR and English texts)
  | "insight-offline" // the same, with the network gone
  | "signed-out" // no session
  | "onboarding" // signed in, no Home yet
  | "no-home" // onboarding done and the Resident has no Home (NoHome's `later` view)
  | "left-home" // a Resident of "Apartamento 42, Rua das Flores" who is about to leave it
  | "left-home-unnamed" // the same for a Home made before names
  | "invite" // signed in, with an Invite link to open
  | "invite-home" // the same over a Today still loading (every "invite-" data), and the prompt finds the Home
  | "invite-no-home" // the prompt finds no Home
  | "invite-loading" // the prompt's read of the Home is never answered
  | "invite-offline" // that read cannot reach the service
  | "invite-error" // that read fails
  | "rank-protected" // the tier is protected until a date (Main's `protected` chip, TierSheet's `protected` view)
  | "rank-start" // no points yet: Bronze
  | "rank-up" // Platina reached from Ouro: the rank-up moment plays on Today
  | "rank-up-skipped" // Platina reached from Prata
  | "rank-max" // Diamante, no next tier
  | "ranking-top" // Ranking.dc.html's default: the Resident is 7th, inside the top 50
  | "ranking-outside" // 312th, outside the top 50: the own row apart
  | "ranking-ties" // tied positions
  | "ranking-alone" // the only Resident in the ranking
  | "ranking-longest" // a 20-character nickname, a 6-digit total, a 4-digit position
  | "ranking-notin" // not in the ranking: the invitation
  | "ranking-loading" // GET /ranking is held, and the shot is taken before it is released
  | "ranking-error" // GET /ranking fails
  | "signed-out-invite"; // no session, with an Invite link to open

/** What is done on the loaded screen before the shot. Each name has an opener in openers.ts. */
export const STATES = [
  "take", // the first Pool row's Pegar tapped, so the Task is yours
  "task", // the Sheet of the first Task card
  "other-menu", // the Sheet of Ana's open Task in "Dos outros", with its ⋯ menu open
  "other-picker", // the same Sheet's "Quem fez?" step, as it opens
  "other-picker-blocked", // "Quem fez?" of a two-person Task with one of the two unchecked, so Salvar waits
  "other-done", // "Quem fez?" saved: the Task's step with the recorded banner
  "other-error", // "Quem fez?" saved and refused as already recorded: the Task's step with the alert
  "insight-dismissing", // the insight's dismiss tapped and not answered yet
  "insight-failed", // the insight's dismiss tapped and refused
  "tier-sheet", // the Sheet the Today chip opens
  "rank-up", // the rank-up moment, over Today
  "voice", // the voice Sheet, listening
  "voice-interpreting", // what was said is the bubble, and the answer has not come
  "voice-running", // three actions with the countdown running
  "voice-paused", // a tap on the list paused the countdown
  "voice-stopped", // Cancelar stopped the countdown and kept the actions
  "voice-confirm-setting", // "Confirmar comandos de voz" is on: Apply and no countdown
  "voice-partial", // one action, and the words not understood quoted beside it
  "voice-pick-chore", // a Completion that fits two Chores
  "voice-pick-task", // an action that fits two Tasks
  "voice-pick-person", // a Completion with no one named
  "voice-recorded", // one action and one already recorded
  "voice-past-day", // a Completion for yesterday
  "voice-held-by", // a Chore that another Resident holds
  "voice-others", // a Completion for another Resident
  "voice-together", // a Completion by two Residents, a day before yesterday
  "voice-chore", // a Chore to create, which always asks for Apply
  "voice-applying", // three actions being sent
  "voice-results", // the three sent, the second refused
  "voice-error-model", // the interpret call timed out
  "voice-error-limit", // the day's commands are used up
  "voice-error-device", // the browser refused the microphone
  "join-ready", // the join prompt for a Resident with no Home
  "join-loading", // the join prompt while the Home is read
  "join-load-failed", // the join prompt whose Home read failed
  "join-signed-out", // the failed Home read, retried after the stored session is gone
  "join-ready-failed", // "Entrar neste lar" tapped with no connection
  "join-joining", // "Entrar neste lar" tapped and not answered
  "join-dead-not-found", // the join refused: no such Invite
  "join-dead-used", // the join refused: already used
  "join-dead-expired", // the join refused: expired
  "join-warning", // the leave warning
  "join-warning-failed", // the leave confirmed and refused
  "join-warning-joining", // the leave confirmed and not answered
  "start-choice", // the start choice, after joining through an Invite
  "invite-rating", // the rating page, after joining through an Invite
  "leave", // the Leave Home confirm
  "left", // Sair do lar confirmed: the no-Home screen with the create fields as the artboard fills them
  "left-join", // the same with "Tenho um convite" chosen
  "left-busy", // the same with Continue sent and not answered
  "left-error", // the same with Continue sent and refused
  "no-home-filled", // the no-Home screen of a later sign-in, with the name filled
  "invite-sheet", // the Sheet of the Invite row on Home
  "home-settings", // the Sheet of the Home settings row on Home
  "home-history", // the Histórico Sheet, from its row on Home
  "home-history-chore", // the Histórico Sheet filtered by one Chore
  "home-history-filtered-empty", // the Histórico Sheet filtered by a Chore and a Category that never met
  "edit-completion", // the Corrigir conclusão Sheet of a one-person entry, opened from the Histórico
  "edit-completion-pair", // the same for a two-person entry, with one of the two unchecked and the wrong-count error
  "history-toast", // the Histórico after saving a correction, with the Desfazer Toast
  "go-offline", // the network goes away, so the screen says it is offline
  "ranking-left", // Sair do ranking from the nickname form: back on the ranking, with the Toast
  "nickname-optin", // the opt-in form with LavaTudo typed
  "nickname-short", // the opt-in form with two characters typed
  "nickname-long", // the opt-in form with 22 characters typed
  "nickname-chars", // the opt-in form with a control character sent and refused
  "nickname-taken", // the opt-in form with a nickname in use sent and refused
  "nickname-offline", // the opt-in form with LavaTudo typed and no connection
  "nickname-saving", // the opt-in form with LavaTudo sent and not answered
  "confirm-email", // the Confirm screen, which needs the e-mail from the sign-up step
  "confirm-done", // Account created: sign up through the form, then confirm the code
  "forgot-code", // the second step of Forgot password, a new password half typed against the rules
  "me-baseline", // the Baseline Sheet, from its row on Me
  "me-preferences", // the Preferences Sheet
  "me-restrictions", // the Restrictions Sheet
  "me-appearance", // the Theme and language Sheet
  "me-voice-confirm", // the "Confirmar comandos de voz" switch, turned on
  "me-insight-read", // the first week of Resumos da semana, read in its Sheet
  "me-account", // the Account Sheet, with Sign out
  "me-away-upcoming", // Away saved with a start after today
  "me-away-current", // Away saved starting today
  "me-away-none", // the Away Sheet, opened from the row with no period
  "me-away-scheduled", // the Away Sheet over a period starting after today
  "me-away-current-sheet", // the Away Sheet over a period that has started: the start read-only
  "me-away-saving", // Salvar sent and not answered
  "me-away-offline", // the network gone with the Sheet open
  "me-away-failed", // Salvar answered with a failure
  "me-away-end-before-start", // the end typed before the start, refused
  "me-away-start-in-past", // the start refused as before today
  "catalog-questions-offline", // the questions' "Sugerir afazeres" pressed with no connection
  "catalog-questions-error", // the questions' "Sugerir afazeres" pressed and the service failing
  "catalog-questions-invalid", // the questions' "Sugerir afazeres" pressed and two answers refused
  "catalog-questions-confirm", // answers changed after unchecking a suggestion: the confirm before suggesting again
  "catalog-review", // the suggested Chores, after answering with the first questions' defaults
  "catalog-review-saved", // every checked Chore saved: the button is the link to the list
  "catalog-review-offline", // "Adicionar" pressed with no connection
  "catalog-review-error", // "Adicionar" pressed and the service failing
  "catalog-review-partial", // the first Chores saved, the rest failed, one of them refused, one already in the list and checked again
  "catalog-review-refused", // every Chore refused
  "catalog-review-empty", // the Catalog suggested nothing
] as const;
export type State = (typeof STATES)[number];

/** An artboard the app shows today. */
export interface Screen {
  /** The folders of `web/src/domains/` that own it: a change in one of them selects this screen. */
  domains: string[];
  /** The path to open, search included. */
  path: string;
  data?: Data;
  state?: State;
  /** For "onboarding" data: the step already walked, so the Home exists and this screen is reachable. Absent: no Home yet. */
  stored?: string;
  /** The artboard's `view` prop to shoot it with, when its default view is not the state this screen is shot in. */
  view?: string;
  /** A browser to shoot with, when the screen depends on it: the iPhone Safari tab that needs the app installed before reminders. */
  userAgent?: string;
  /**
   * More states of the same artboard, by the value of its `view` prop (`?view=other`): each is shot beside the artboard
   * at that view, with these in place of `data` and `state`. The entry's own `data` and `state` are the artboard's default view.
   */
  views?: Record<string, Pick<Screen, "data" | "state" | "props">>;
  /** The artboard's props other than `view`, as a query ("voiceConfirm=true"): set on a view of an artboard whose states are not a `view`. */
  props?: string;
}
/** An artboard with nothing to shoot yet: why, and the ticket that removes the entry when it names one. */
export interface NoScreen {
  none: string;
}
export type Entry = Screen | NoScreen;

const at = (path: string, domains: string[], rest: Pick<Screen, "data" | "state" | "stored" | "userAgent" | "view" | "views" | "props"> = {}): Screen => ({ path, domains, ...rest });
const none = (reason: string): NoScreen => ({ none: reason });

const onboard = (step: string, domains: string[], stored?: string, userAgent?: string): Screen =>
  at(`/welcome/${step}`, ["onboarding", ...domains], { data: "onboarding", stored, userAgent });
const IPHONE_SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const TODAY = ["dayplan", "ranks"];

/** One entry per file of docs/design/homeowner/, by artboard name. screens.test.ts fails when a file has none. */
export const SCREENS: Record<string, Entry> = {
  // Hoje
  Main: at("/", [...TODAY, "voice"], {
    views: {
      "chip-protected": { data: "rank-protected", props: "chip=protected" },
      "chip-start": { data: "rank-start", props: "chip=start" },
      "chip-max": { data: "rank-max", props: "chip=max" },
      taken: { state: "take" },
      rescue: { data: "rescue" },
      rest: { data: "rest" },
      empty: { data: "empty" },
      before: { data: "before" },
    },
  }),
  TodayDone: at("/", TODAY, { data: "done" }),
  TodayLoading: at("/", TODAY, { data: "loading" }),
  TodayOffline: at("/", TODAY, { data: "offline" }),
  // The card; `none` is Today with no insight (the default data has none), which the artboard also draws for a failed read.
  TodayInsight: at("/", ["insight", "home", ...TODAY], {
    data: "insight",
    views: {
      none: { data: "default" },
      loading: { data: "loading" },
      dismissing: { data: "insight", state: "insight-dismissing" },
      failed: { data: "insight", state: "insight-failed" },
      offline: { data: "insight-offline" },
    },
  }),
  TaskSheet: at("/", TODAY, {
    state: "task",
    // Another Resident's Task: the menu, then each step of "Registrar conclusão" (the holder is Ana, the Home's third Resident Bia).
    views: {
      rescue: { data: "rescue", state: "task" },
      other: { data: "other-task", state: "other-menu" },
      "other-picker": { data: "other-task", state: "other-picker" },
      "other-picker-two": { data: "other-task-two", state: "other-picker" },
      "other-picker-blocked": { data: "other-task-two", state: "other-picker-blocked" },
      "other-done": { data: "other-task", state: "other-done" },
      "other-error": { data: "other-task", state: "other-error" },
    },
  }),
  TierSheet: at("/", ["ranks"], {
    state: "tier-sheet",
    views: {
      protected: { data: "rank-protected", state: "tier-sheet" },
      start: { data: "rank-start", state: "tier-sheet" },
      max: { data: "rank-max", state: "tier-sheet" },
    },
  }),
  // The voice Sheet opens listening; the artboard defaults to its running view, which is the timer's (#1098).
  VoiceSheet: at("/", ["voice"], {
    state: "voice",
    view: "listening",
    views: {
      interpreting: { state: "voice-interpreting" },
      running: { state: "voice-running" },
      paused: { state: "voice-paused" },
      stopped: { state: "voice-stopped" },
      "confirm-setting": { state: "voice-confirm-setting" },
      "confirm-chore": { state: "voice-chore" },
      partial: { state: "voice-partial" },
      "pick-chore": { state: "voice-pick-chore" },
      "pick-task": { state: "voice-pick-task" },
      "pick-person": { state: "voice-pick-person" },
      "past-day": { state: "voice-past-day" },
      "held-by": { state: "voice-held-by" },
      others: { state: "voice-others" },
      together: { state: "voice-together" },
      "already-recorded": { state: "voice-recorded" },
      applying: { state: "voice-applying" },
      results: { state: "voice-results" },
      "error-model": { state: "voice-error-model" },
      "error-limit": { state: "voice-error-limit" },
      "error-device": { state: "voice-error-device" },
    },
  }),
  StartChoice: at("/#invite=abc123", ["startchoice", "invite"], { data: "invite", state: "start-choice" }),
  // Afazeres
  Chores: at("/chores", ["chores"]),
  ChoreSheet: at("/chores?edit=louca", ["chores"]),
  ChoresEmpty: at("/chores", ["chores"], { data: "no-chores" }),
  CatalogQuestions: at("/chores/catalog", ["catalog", "chores"], {
    views: {
      offline: { state: "catalog-questions-offline" },
      error: { state: "catalog-questions-error" },
      invalid: { state: "catalog-questions-invalid" },
      confirm: { state: "catalog-questions-confirm" },
    },
  }),
  CatalogReview: at("/chores/catalog", ["catalog", "chores"], {
    state: "catalog-review",
    views: {
      saved: { state: "catalog-review-saved" },
      offline: { state: "catalog-review-offline" },
      error: { state: "catalog-review-error" },
      partial: { state: "catalog-review-partial" },
      refused: { state: "catalog-review-refused" },
      empty: { state: "catalog-review-empty" },
    },
  }),
  // Lar
  Home: at("/home", ["home", "residents", "ranks"]),
  Resident: at("/home/residents/resident-2", ["residents", "ranks"]),
  InviteSheet: at("/home", ["home", "invite"], { state: "invite-sheet" }),
  HomeSettings: at("/home", ["home"], { state: "home-settings" }),
  LeaveDialog: at("/home", ["home"], { state: "leave" }),
  HistorySheet: at("/home", ["residents", "home"], { state: "home-history" }),
  HistoryFiltered: at("/home", ["residents", "home"], { state: "home-history-chore" }),
  HistoryEmpty: at("/home", ["residents", "home"], { data: "no-history", state: "home-history" }),
  HistoryFilteredEmpty: at("/home", ["residents", "home"], { state: "home-history-filtered-empty" }),
  EditCompletionSheet: at("/home", ["residents", "home"], { state: "edit-completion" }),
  EditCompletionPair: at("/home", ["residents", "home"], { data: "two-people", state: "edit-completion-pair" }),
  HistoryToast: at("/home", ["residents", "home"], { state: "history-toast" }),
  // Eu
  // The artboard's `voiceConfirm` prop is not a view: the second pair is the same screen with the switch on.
  Me: at("/me", ["profile", "settings", "residents", "push", "insight", "ranks"], {
    views: {
      "voice-confirm-on": { state: "me-voice-confirm", props: "voiceConfirm=true" },
      "away-upcoming": { state: "me-away-upcoming", props: "away=upcoming" },
      "away-current": { state: "me-away-current", props: "away=current" },
    },
  }),
  MeInsights: at("/me/insights", ["insight"], {
    views: {
      read: { state: "me-insight-read" },
      empty: { data: "insights-empty" },
      error: { data: "insights-error" },
      loading: { data: "insights-loading" },
    },
  }),
  NameEdit: at("/me/edit", ["profile"]),
  // Me's default data is the Resident at 312th (Me.dc.html); the ranking's own default is 7th.
  Ranking: at("/ranking", ["ranks"], {
    data: "ranking-top",
    views: {
      outside: { data: "ranking-outside" },
      ties: { data: "ranking-ties" },
      alone: { data: "ranking-alone" },
      longest: { data: "ranking-longest" },
      notin: { data: "ranking-notin" },
      left: { data: "ranking-top", state: "ranking-left" },
      loading: { data: "ranking-loading" },
      error: { data: "ranking-error" },
      offline: { data: "ranking-outside", state: "go-offline" },
    },
  }),
  NicknameEdit: at("/ranking/nickname", ["ranks"], {
    data: "ranking-notin",
    state: "nickname-optin",
    views: {
      rename: { data: "ranking-top" },
      short: { data: "ranking-notin", state: "nickname-short" },
      long: { data: "ranking-notin", state: "nickname-long" },
      chars: { data: "ranking-notin", state: "nickname-chars" },
      taken: { data: "ranking-notin", state: "nickname-taken" },
      offline: { data: "ranking-notin", state: "nickname-offline" },
      saving: { data: "ranking-notin", state: "nickname-saving" },
    },
  }),
  AwaySheet: at("/me", ["profile"], {
    state: "me-away-none",
    views: {
      none: { state: "me-away-none" },
      scheduled: { state: "me-away-scheduled" },
      current: { state: "me-away-current-sheet" },
      saving: { state: "me-away-saving" },
      offline: { state: "me-away-offline" },
      failed: { state: "me-away-failed" },
      endBeforeStart: { state: "me-away-end-before-start" },
      startInPast: { state: "me-away-start-in-past" },
    },
  }),
  BaselineSheet: at("/me", ["profile"], { state: "me-baseline" }),
  PreferencesSheet: at("/me", ["profile"], { state: "me-preferences" }),
  RestrictionsSheet: at("/me", ["profile"], { state: "me-restrictions" }),
  AppearanceSheet: at("/me", ["settings"], { state: "me-appearance" }),
  AccountSheet: at("/me", ["auth"], { state: "me-account" }),
  // Entrada
  SignIn: at("/signin", ["auth"], { data: "signed-out" }),
  SignUp: at("/signup", ["auth"], { data: "signed-out" }),
  Confirm: at("/signup", ["auth"], { data: "signed-out", state: "confirm-email" }),
  SignUpDone: at("/signup", ["auth"], { data: "signed-out", state: "confirm-done" }),
  ForgotPasswordEmail: at("/forgot-password", ["auth"], { data: "signed-out" }),
  ForgotPassword: at("/forgot-password", ["auth"], { data: "signed-out", state: "forgot-code" }),
  OnboardHome: onboard("home", ["home"]),
  OnboardBaseline: onboard("baseline", ["profile"], "home"),
  OnboardRestrictions: onboard("restrictions", ["profile"], "baseline"),
  OnboardPreferences: onboard("preferences", ["profile"], "restrictions"),
  OnboardReminders: onboard("finish", ["push"], "preferences", IPHONE_SAFARI),
  // The signed-out visitor with an Invite link is sent to /invite.
  InviteSignedOut: at("/#invite=abc123", ["invite"], { data: "signed-out-invite" }),
  NoHome: at("/home", ["home", "onboarding"], {
    data: "left-home",
    state: "left",
    views: {
      "left-unnamed": { data: "left-home-unnamed", state: "left" },
      later: { data: "no-home", state: "no-home-filled" },
      join: { data: "left-home", state: "left-join" },
      busy: { data: "left-home", state: "left-busy" },
      error: { data: "left-home", state: "left-error" },
    },
  }),
  // The artboard's default view is `ready`, which needs a Resident with no Home.
  JoinInvite: at("/#invite=abc123", ["invite"], {
    data: "invite-no-home",
    state: "join-ready",
    views: {
      loading: { data: "invite-loading", state: "join-loading" },
      offline: { data: "invite-offline", state: "join-load-failed" },
      error: { data: "invite-error", state: "join-load-failed" },
      "not-signed-in": { data: "invite-error", state: "join-signed-out" },
      "dead-not-found": { data: "invite-no-home", state: "join-dead-not-found" },
      "dead-used": { data: "invite-no-home", state: "join-dead-used" },
      "dead-expired": { data: "invite-no-home", state: "join-dead-expired" },
      "ready-failed": { data: "invite-no-home", state: "join-ready-failed" },
      joining: { data: "invite-no-home", state: "join-joining" },
      warning: { data: "invite-home", state: "join-warning" },
      "warning-failed": { data: "invite-home", state: "join-warning-failed" },
      "warning-joining": { data: "invite-home", state: "join-warning-joining" },
    },
  }),
  InviteRating: at("/#invite=abc123", ["invite"], { data: "invite", state: "invite-rating" }),
  // Partes
  BottomBar: none("A part: every tab shot shows it."),
  Parts: none("A component sheet, not a screen."),
  Tiers: none("A component sheet (emblems, frame, chip), not a screen: Bedrock's showcase draws them (#1168)."),
  TierEmblem: none("A part: the tier chip, the Sheet, the frames and the housemate's page draw it."),
  TierFrame: none("A part: Me, Home and Resident draw it."),
  TierChip: none("A part: Main draws it in each state."),
  RankUp: at("/", ["ranks"], { data: "rank-up", state: "rank-up", views: { skipped: { data: "rank-up-skipped", state: "rank-up", props: "skipped=true" } } }),
  EntryFlow: none("A part: every Entrada artboard renders it at one step."),
};

/** A one-line caption from the entry's data and state, defaults left out: `data=no-history · state=home-history`, plus the artboard's `view` when it is set. `stored`, `userAgent` and `path` are setup, not state. */
export function captionOf(entry: Screen): string {
  const parts = [entry.data && entry.data !== "default" ? `data=${entry.data}` : "", entry.state ? `state=${entry.state}` : "", entry.view ? `view=${entry.view}` : ""].filter(Boolean);
  return parts.length ? parts.join(" · ") : "default";
}

/** The four tabs: a change to the app frame alone shoots them all. */
const TABS = ["Main", "Chores", "Home", "Me"];

/**
 * Artboards that overflow the 390px phone today, each with the screen ticket that removes the entry.
 * Lowering MAX_EXEMPT is how that ticket proves it: the list only shrinks (screens.test.ts),
 * and raising the bound needs the maintainer (a `high` floor in pr-risk.sh).
 */
export const OVERFLOW_EXEMPT = new Set<string>([]);
export const MAX_EXEMPT = 0;

/**
 * Screens with a serious or critical axe contrast or target-size violation (PWA_AXE_RULES, ADR 0042) that is not fixed yet: each entry needs a reason comment and a ticket.
 * Lowering MAX_AXE_EXEMPT is how the fix proves it: the list only shrinks (screens.test.ts),
 * and raising the bound needs the maintainer (a `high` floor in pr-risk.sh).
 */
export const AXE_EXEMPT = new Set<string>([]);
export const MAX_AXE_EXEMPT = 0;

/**
 * The artboards a pull request's changed files select, sorted: the ones of each domain folder changed; else the four
 * tabs for an app frame change; every screen for a change to `index.css`; else `Main` for shared code. A frame change that comes with a domain's screens is
 * wiring for them (routes, session), so the tabs would only bury the screens the change is about.
 */
export function changedArtboards(changedFiles: string[]): string[] {
  const files = changedFiles.filter((f) => !/\.test\.tsx?$/.test(f) && !f.startsWith("web/src/sw"));
  // The base styles reach every screen, so a change to them shoots all of them (what PAIRS_ALL does).
  if (files.includes("web/src/index.css")) return Object.entries(SCREENS).flatMap(([name, entry]) => ("path" in entry ? [name] : [])).sort();
  const domains = new Set(files.map((f) => /^web\/src\/domains\/([^/]+)\//.exec(f)?.[1]).filter((d): d is string => d !== undefined));
  const picked = Object.entries(SCREENS).flatMap(([name, entry]) => ("domains" in entry && entry.domains.some((d) => domains.has(d)) ? [name] : []));
  if (picked.length > 0) return picked.sort();
  return files.some((f) => f.startsWith("web/src/app/")) ? [...TABS].sort() : ["Main"];
}
