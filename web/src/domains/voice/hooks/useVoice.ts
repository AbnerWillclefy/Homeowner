import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useReducer, useRef, useState } from "react";
import { useShell } from "../../../app/components/ShellContext";
import { useI18n } from "../../../shared/i18n";
import { readVoiceConfirm } from "../../../shared/voice/confirmSetting";
import { useUndoFlush } from "../../../shared/undo/useUndoable";
import { choresKey } from "../../chores/api/queries";
import { dayPlanKey } from "../../dayplan/api/queries";
import { homeToday } from "../../dayplan/logic/markDone";
import { residentsKey, residentsQuery } from "../../residents/api/queries";
import { rankKey } from "../../ranks/api/queries";
import { getVoiceAllowance, interpret, type InterpretResult, type PlainAction, type Turn, type VoiceAction } from "../api/api";
import { applyPending, type SendResult } from "../logic/apply";
import { canConfirm, toSend } from "../logic/candidates";
import { choose, choosePerson, clear, pending, remove, reply, type Conversation } from "../logic/conversation";
import type { Who } from "../logic/label";
import { speechError } from "../logic/errors";
import { sendAction } from "../logic/send";
import { factsOf, idle, timerReducer, usesNames } from "../logic/timer";
import { listenOnce, recognitionCtor } from "../logic/speech";
import { hideMic } from "./useMicHidden";

/** How often the countdown is looked at; the time itself comes from the clock, so a throttled tab does not stretch it. */
const TICK_MS = 250;

/** What the server accepts; a longer transcript is never sent. */
const MAX_TRANSCRIPT = 500;

/**
 * `unavailable` is voice off (503). `failed` is the AI failing or timing out, and `offline` no connection; both resend
 * the same words. `error` is anything else worth a retry. `device` and `permission` come from the browser.
 */
export type VoiceMessage = "nothing" | "split" | "unavailable" | "error" | "failed" | "limit" | "device" | "permission" | "offline";

export type VoiceState =
  | { kind: "idle" }
  | { kind: "listening" }
  | { kind: "working" }
  /**
   * The pending list is the conversation's. `partial`: part of the sentence was not understood, and `notUnderstood` are
   * its words, quoted. They are not actions: never sent, never counted and never in the history.
   */
  | { kind: "review"; partial: boolean; notUnderstood: string[] }
  | { kind: "applying"; actions: PlainAction[] }
  | { kind: "results"; actions: PlainAction[]; results: SendResult[] }
  | { kind: "message"; message: VoiceMessage };

/** What each way the interpret call can fail says. */
const FAILED = {
  limit: "limit",
  unavailable: "unavailable",
  failed: "failed",
  invalid: "error",
  offline: "offline",
  error: "error",
  "not-signed-in": "error",
} as const satisfies Record<Exclude<InterpretResult["kind"], "ok">, VoiceMessage>;

/** The voice panel's conversation: listen, interpret with the earlier turns, review, apply one by one. The logic is in `logic/conversation.ts`; this wires it to the browser and the API. */
export function useVoice() {
  const { locale } = useI18n();
  const { home } = useShell();
  const zone = home.state.kind === "ready" ? home.state.home.timezone : null;
  // The server counts the day in the Home's timezone; no Home yet means no gate, so the server decides.
  const today = () => (zone ? homeToday(zone) : null);
  const queryClient = useQueryClient();
  const flushHeld = useUndoFlush();
  const [state, setState] = useState<VoiceState>({ kind: "idle" });
  const [isOpen, setOpen] = useState(false);
  const listening = useRef<AbortController | null>(null);
  // Aborted by the big mic button: stop listening and send what was heard.
  const finished = useRef<AbortController | null>(null);
  // The commands left today: read when the panel opens, then taken from each answer. Null while unknown or when the read failed, so "0" is never shown from a failure.
  const [remaining, setRemaining] = useState<number | null>(null);
  // Memory only, and only for the Home's day it was reached: the server resets per day and is the authority.
  const limitDay = useRef<string | null>(null);
  const transcript = useRef("");
  // The turns since the last apply, in component state only: closing the Sheet drops them.
  const [conversation, setConversation] = useState<Conversation>(clear);
  // The apply timer, a pure state machine (`logic/timer.ts`); `applying` is what sends.
  const [timer, dispatchTimer] = useReducer(timerReducer, idle);
  // What the Resident last said, kept for the bubble through the results.
  const [heard, setHeard] = useState("");
  // Names come only from the Home's own residents, never from the model.
  const residents = useQuery({ ...residentsQuery, enabled: isOpen });
  const people = residents.data ?? [];
  const actions = pending(conversation);
  const who: Who = {
    today: today() ?? "",
    you: people.find((r) => r.you)?.id ?? null,
    name: (id) => people.find((r) => r.id === id)?.name ?? null,
  };

  /** The gate's view of a pending list. Without the Residents a Completion's names cannot be shown, so the timer waits like for a pick. */
  const factsFor = (list: VoiceAction[], partial: boolean) =>
    factsOf(list, partial, readVoiceConfirm(), usesNames(list) && queryClient.getQueryData(residentsKey) === undefined);

  const interpretation = useMutation({ mutationFn: ({ text, history }: { text: string; history: Turn[] }) => interpret(text, locale, history) });
  const apply = useMutation({
    mutationFn: (actions: VoiceAction[]) => {
      const known = new Set(people.map((r) => r.id));
      return applyPending(actions, flushHeld, (action) => sendAction(action, known));
    },
    // Settled, not success: a half-applied queue still changed the screens, and a closed panel still invalidates.
    onSettled: () =>
      Promise.all([choresKey, dayPlanKey, rankKey, residentsKey].map((queryKey) => queryClient.invalidateQueries({ queryKey }))),
  });

  /** Must be called straight from the tap: Safari only lets `start()` run inside the gesture. */
  function open() {
    const ctor = recognitionCtor(window);
    if (!ctor) return;
    listening.current?.abort();
    const run = new AbortController();
    listening.current = run;
    // The microphone stops a running timer; the next reply starts its own.
    dispatchTimer({ type: "tapMic" });
    setOpen(true);
    setRemaining(null);
    // The 20th command was used: say so without listening or calling the API.
    if (limitDay.current !== null && limitDay.current === today()) {
      setRemaining(0);
      return setState({ kind: "message", message: "limit" });
    }
    setState({ kind: "listening" });
    setHeard("");
    finished.current = new AbortController();
    void readAllowance(run.signal);
    void interpretSpeech(listenOnce(ctor, locale, run.signal, finished.current.signal), run.signal, conversation);
  }

  /** A late answer never overwrites a count an interpret answer already gave. */
  async function readAllowance(signal: AbortSignal) {
    const result = await getVoiceAllowance();
    if (!signal.aborted && result.kind === "ok") setRemaining((current) => current ?? result.remaining);
  }

  async function interpretSpeech(listened: ReturnType<typeof listenOnce>, signal: AbortSignal, history: Conversation) {
    const speech = await listened;
    if (signal.aborted) return;
    if (speech.kind === "error") return setState({ kind: "message", message: speechError(speech.code, navigator.onLine) });
    const text = speech.kind === "transcript" ? speech.text.trim() : "";
    // Nothing heard or too long: no call, so no voice call is spent.
    if (!text || [...text].length > MAX_TRANSCRIPT) return setState({ kind: "message", message: "nothing" });
    transcript.current = text;
    await interpretText(text, signal, history);
  }

  async function interpretText(text: string, signal: AbortSignal, history: Conversation) {
    setHeard(text);
    setState({ kind: "working" });
    const result = await interpretation.mutateAsync({ text, history });
    if (signal.aborted) return;
    if (result.kind === "limit") {
      limitDay.current = today();
      setRemaining(0);
    }
    if (result.kind !== "ok") return setState({ kind: "message", message: FAILED[result.kind] });
    const { status, actions, notUnderstood } = result.interpretation;
    limitDay.current = result.interpretation.remaining === 0 ? today() : null;
    setRemaining(result.interpretation.remaining);
    if (status === "too_many") return setState({ kind: "message", message: "split" });
    if ((status !== "ok" && status !== "partial") || actions.length === 0) return setState({ kind: "message", message: "nothing" });
    // The reply replaces what was pending, and the turn it answers joins the history.
    setConversation((c) => reply(c, text, actions));
    setState({ kind: "review", partial: status === "partial", notUnderstood: status === "partial" ? notUnderstood : [] });
    dispatchTimer({ type: "reply", facts: factsFor(actions, status === "partial"), now: performance.now() });
  }

  /** Sends the same words again without listening. Nothing was applied, so it costs one more voice call. */
  function retry() {
    const run = listening.current;
    if (run && !run.signal.aborted) void interpretText(transcript.current, run.signal, conversation);
  }

  /** Ends listening now; what was heard is sent as usual. */
  function stop() {
    finished.current?.abort();
  }

  function close() {
    // Only now: the mic leaving the bar would unmount the panel that is explaining why.
    if (state.kind === "message" && state.message === "device") hideMic();
    listening.current?.abort();
    // Closing drops a running timer without applying.
    dispatchTimer({ type: "tapMic" });
    setConversation(clear());
    setOpen(false);
  }

    /** Changes the pending list and tells the timer what is left of it. */
  function change(event: "remove" | "pick", next: (c: Conversation) => Conversation) {
    if (state.kind !== "review") return;
    const after = next(conversation);
    setConversation(after);
    dispatchTimer({ type: event, facts: factsFor(pending(after), state.partial), now: performance.now() });
  }

  /** Removes one action from the reply; a running timer stops. */
  const removeAction = (index: number) => change("remove", (c) => remove(c, index));
  /** Hides one quoted row. `partial` stays, so the gate and its reason stay: removing a quote is not consent to start a timer. */
  const removeQuote = (index: number) => setState((s) => (s.kind === "review" ? { ...s, notUnderstood: s.notUnderstood.filter((_, i) => i !== index) } : s));
  /** Turns an action with several matches into the candidate the Resident picked. */
  const chooseCandidate = (index: number, candidate: number) => change("pick", (c) => choose(c, index, candidate));
  /** Resolves one person slot of a Completion to the Resident picked. */
  const choosePersonOf = (index: number, slot: number, residentId: string) => change("pick", (c) => choosePerson(c, index, slot, residentId));

  /** A tap or the focus landing in the list pauses the timer; it never resumes by itself. */
  const pauseList = () => dispatchTimer({ type: "tapList", now: performance.now() });
  const resume = () => dispatchTimer({ type: "resume", now: performance.now() });
  const cancelTimer = () => dispatchTimer({ type: "cancel" });

  // One interval drives the countdown while it runs.
  const running = timer.kind === "running";
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => dispatchTimer({ type: "tick", now: performance.now() }), TICK_MS);
    return () => clearInterval(id);
  }, [running]);

  // Leaving the app or going offline cancels it: nothing is applied while the page is hidden or offline.
  useEffect(() => {
    const onHide = () => document.visibilityState === "hidden" && dispatchTimer({ type: "hidden" });
    const onOffline = () => dispatchTimer({ type: "offline" });
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("offline", onOffline);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  // The Residents arrived: a wait for names is over.
  useEffect(() => {
    if (residents.data && state.kind === "review") dispatchTimer({ type: "pick", facts: factsFor(actions, state.partial), now: performance.now() });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the arrival of the Residents matters
  }, [residents.data]);

  // The timer (or Confirm) ended in `applying`: send once.
  const applying = timer.kind === "applying";
  useEffect(() => {
    if (applying) void send();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per entry into `applying`
  }, [applying]);

  /** Confirm: applies what is left; only possible once every pick is made or its action removed. */
  const confirm = () => state.kind === "review" && canConfirm(actions) && dispatchTimer({ type: "confirm" });

  /** Sends what is left; already recorded ones never. Reached only through the timer's `applying`. */
  async function send() {
    const run = listening.current;
    // Went offline since the timer started: Confirm is off then, so stop and keep the actions.
    if (!navigator.onLine) return void dispatchTimer({ type: "offline" });
    if (state.kind !== "review" || !canConfirm(actions) || run?.signal.aborted) return void dispatchTimer({ type: "tapMic" });
    // canConfirm left no choice, so what is sent is plain.
    const sent = toSend(actions) as PlainAction[];
    setState({ kind: "applying", actions: sent });
    // The apply ends the conversation: what is said next starts a new one.
    setConversation(clear());
    const results = await apply.mutateAsync(actions);
    // The panel was closed meanwhile; onSettled has already refreshed the caches.
    if (run?.signal.aborted) return;
    setState({ kind: "results", actions: sent, results });
  }

  return { state, timer, isOpen, remaining, heard, actions, residents, who, open, stop, close, remove: removeAction, removeQuote, choose: chooseCandidate, choosePerson: choosePersonOf, retry, confirm, pauseList, resume, cancelTimer };
}

export type Voice = ReturnType<typeof useVoice>;
