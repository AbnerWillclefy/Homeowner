import { Check, Circle, CircleCheck, CircleX, Clock, Info, Mic, Pencil, Plus, TriangleAlert, X, type LucideIcon } from "lucide-react";
import type { RefObject } from "react";
import { Banner, Button, List, ProgressBar, Sheet, Skeleton } from "@homeowner/bedrock";
import { useI18n, type MessageKey } from "../../../shared/i18n";
import { useOnline } from "../../../shared/useOnline";
import type { Resident } from "../../residents/api/api";
import { Avatar } from "../../residents/components/Avatar";
import type { PlainAction } from "../api/api";
import type { Voice, VoiceMessage } from "../hooks/useVoice";
import { canConfirm, isRecorded, openSlots, slotOptions, toSend } from "../logic/candidates";
import type { Gate } from "../logic/timer";
import { failureKey } from "../logic/failure";
import { actionLabel, actionRow, choiceAsk, pickOption } from "../logic/label";

const MESSAGE: Record<VoiceMessage, MessageKey> = {
  nothing: "voice.nothing",
  split: "voice.split",
  unavailable: "voice.unavailable",
  error: "voice.error",
  failed: "voice.failed",
  limit: "voice.limit",
  device: "voice.device",
  permission: "voice.permission",
  offline: "voice.offline",
};
// The banner's second line: what happened to the Home, or what to do about it.
const NOTE: Partial<Record<VoiceMessage, MessageKey>> = {
  failed: "voice.failed.note",
  permission: "voice.permission.note",
  offline: "voice.offline.note",
};
// Speaking again cannot fix these: voice is off, used up, missing on this device, or retried with the same words.
// `offline` is not here: it resends words that were heard, and offers speaking again only when none were.
const NO_AGAIN: VoiceMessage[] = ["unavailable", "limit", "device", "failed"];
// What the Resident said stays on screen beside these, because they are about those very words.
const ABOUT_WORDS: VoiceMessage[] = ["failed", "error", "offline"];

// What each proposal does, as the icon in its row's tile; the words beside it always say the same.
const REASON = { setting: "voice.reason.setting", chore: "voice.reason.chore", partial: "voice.reason.partial" } as const satisfies Record<Exclude<Gate, "pick">, MessageKey>;

const ICONS: Record<PlainAction["kind"], LucideIcon> = {
  create_chore: Plus,
  edit_chore: Pencil,
  take: CircleCheck,
  record: CircleCheck,
  refuse: CircleX,
};
const TILE = "grid size-10 shrink-0 place-items-center rounded-md";
const ROW = "flex min-h-16 items-start gap-4 px-4 py-2";
// The Resident's words, right-aligned like a chat message; the reply below is a card with a square corner at its left.
const BUBBLE = "max-w-[85%] self-end rounded-lg rounded-br-sm bg-brand px-4 py-2 body text-on-brand [overflow-wrap:anywhere]";
const CARD = "self-stretch rounded-bl-sm";
const PICK =
  "body-strong flex min-h-control-lg w-full cursor-pointer items-center gap-4 rounded-md border border-border-strong bg-surface px-4 py-2 text-left outline-none hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

/**
 * The voice Sheet as a conversation: what the Resident said is the bubble, the reply is the card of actions, and
 * everything that acts (apply, speak again, the microphone) is the footer, which never scrolls. It always says how
 * many commands are left today once it knows; a failed read says nothing rather than "0". Only the frame and layout
 * are here: the states and the words come from `useVoice` and `logic/`.
 */
export function VoicePanel({ voice, returnFocusRef }: { voice: Voice; returnFocusRef: RefObject<HTMLElement | null> }) {
  const { t, locale } = useI18n();
  const online = useOnline();
  const { state, remaining, actions, who, residents } = voice;
  const row = (action: PlainAction) => actionRow(action, t, locale, who);
  const label = (action: PlainAction) => actionLabel(action, t, locale, who);
  const review = state.kind === "review" ? state : null;
  const people = residents.data ?? [];
  // A Completion's names come from the residents read; without it a person pick cannot be shown or a name written.
  const needsResidents = review !== null && actions.some((a) => a.kind === "record" || a.kind === "choice");
  const residentsFailed = needsResidents && residents.isError;
  const waitingForPick = actions.some((a) => a.kind === "choice" || (a.kind === "record" && openSlots(a).length > 0));
  const count = toSend(actions).length;
  const canSend = review !== null && online && !residentsFailed && canConfirm(actions);
  const { timer } = voice;
  // Why Confirm is the only way: the timer's gate says it. A pick is not a reason but a wait, shown as the timer's own line.
  const reason = timer.kind === "gated" && timer.reason !== "pick" ? REASON[timer.reason] : null;
  const waiting = waitingForPick || (timer.kind === "gated" && timer.reason === "pick");
  const seconds = (ms: number) => Math.ceil(ms / 1000);
  const countdown = (ms: number) => t("voice.timer.in", { count: seconds(ms) });
  // The line above the buttons: the countdown, or why there is none.
  const meta =
    timer.kind === "running"
      ? ([countdown(timer.left), t("voice.timer.hint")] as const)
      : timer.kind === "paused"
        ? ([t("voice.timer.paused"), t("voice.timer.pausedHint")] as const)
        : timer.kind === "stopped"
          ? ([t("voice.timer.stopped"), t("voice.timer.stoppedHint")] as const)
          : waiting
            ? ([t("voice.timer.wait"), t("voice.timer.waitHint")] as const)
            : null;
  const bar = timer.kind === "running" || timer.kind === "paused";
  const timerLine = meta && (
    <>
      {bar ? (
        <ProgressBar
          value={timer.left}
          max={timer.total}
          label={t("voice.timer")}
          valueText={meta[0]}
          tone={timer.kind === "paused" ? "warning" : "brand"}
          start={<span className="font-medium">{meta[0]}</span>}
          end={meta[1]}
        />
      ) : (
        <p id="voice-timer-line" className="caption m-0 flex justify-between gap-4">
          <span className="font-medium text-text">{meta[0]}</span>
          <span className="text-text-muted">{meta[1]}</span>
        </p>
      )}
    </>
  );
  const ticking = timer.kind === "running" || timer.kind === "paused";
  // Cancel stops a timer that runs and keeps the actions; with none running it closes the Sheet.
  const cancel = (
    <Button size="lg" variant="secondary" onClick={ticking ? voice.cancelTimer : voice.close}>
      {t("voice.cancel")}
    </Button>
  );
  const confirmLabel = t(timer.kind === "running" ? "voice.now" : "voice.confirm", { count });
  const showWords = voice.heard !== "" && (state.kind === "working" || state.kind === "review" || state.kind === "applying" || state.kind === "results" || (state.kind === "message" && ABOUT_WORDS.includes(state.message)));

  const failedCount = state.kind === "results" ? state.results.filter((r) => r.kind === "failed").length : 0;

  // Decided on `heard`: the hook's last transcript can be an earlier command's.
  const resend = state.kind === "message" && (state.message === "failed" || state.message === "offline") && voice.heard !== "";

  // A refused microphone was never heard, so there is nothing to say "again".
  const denied = state.kind === "message" && state.message === "permission";
  const again = (variant: "primary" | "ghost") => (
    <Button size="lg" variant={variant} icon={denied ? undefined : Mic} onClick={voice.open} disabled={!online}>
      {t(denied ? "voice.retry" : "voice.again")}
    </Button>
  );

  const footer =
    state.kind === "listening" ? (
      <div className="flex justify-center">
        <button
          type="button"
          onClick={voice.stop}
          aria-label={t("voice.stop")}
          className="grid size-18 cursor-pointer place-items-center rounded-full border border-transparent bg-brand text-on-brand outline-none hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          <Mic aria-hidden="true" className="size-6" />
        </button>
      </div>
    ) : state.kind === "working" ? (
      <Button size="lg" variant="secondary" onClick={voice.close}>
        {t("voice.cancel")}
      </Button>
    ) : review ? (
      <>
        {timerLine}
        {reason && (
          <p id="voice-confirm-reason" className="caption m-0 flex items-start gap-2 text-text-muted">
            <Info aria-hidden="true" className="size-3 shrink-0" />
            {t(reason)}
          </p>
        )}
        {actions.length > 0 ? (
          <>
            <div className="grid grid-cols-2 gap-2">
              {cancel}
              <Button size="lg" onClick={() => void voice.confirm()} disabled={!canSend} aria-describedby={reason ? "voice-confirm-reason" : waiting ? "voice-timer-line" : undefined}>
                {confirmLabel}
              </Button>
            </div>
            {timer.kind === "paused" ? (
              <div className="grid grid-cols-2 gap-2">
                <Button size="lg" variant="ghost" onClick={voice.resume}>
                  {t("voice.resume")}
                </Button>
                {again("ghost")}
              </div>
            ) : (
              again("ghost")
            )}
          </>
        ) : (
          again("primary")
        )}
      </>
    ) : state.kind === "applying" ? (
      <Button size="lg" loading disabled>
        {t("voice.applying")}
      </Button>
    ) : state.kind === "results" ? (
      <>
        <Button size="lg" variant="secondary" onClick={voice.close}>
          {t("voice.close")}
        </Button>
        {again("ghost")}
      </>
    ) : state.kind === "message" ? (
      <>
        {resend && (
          <Button size="lg" onClick={voice.retry} disabled={!online}>
            {t("voice.retry")}
          </Button>
        )}
        {!resend && !NO_AGAIN.includes(state.message) && again("primary")}
        {state.message === "limit" && (
          <Button size="lg" variant="secondary" onClick={voice.close}>
            {t("voice.close")}
          </Button>
        )}
      </>
    ) : undefined;

  return (
    <Sheet
      open
      onOpenChange={(open) => !open && voice.close()}
      returnFocusRef={returnFocusRef}
      title={t("voice.mic")}
      subtitle={remaining === null ? undefined : t("voice.left", { count: remaining })}
      closeLabel={t("voice.close")}
      dismissible={state.kind !== "applying"}
      size="full"
      footer={footer}
    >
      <div className="flex flex-col gap-4 pb-4">
        {showWords && <div className={BUBBLE}>{voice.heard}</div>}
        {state.kind === "listening" && (
          <div className="flex flex-col items-center gap-4 py-8 text-center">
            <Mic aria-hidden="true" className="size-6 text-brand" />
            <p role="status" className="body my-0">
              {t("voice.listening")}
            </p>
            <p className="body my-0 text-text-muted">{t("voice.example")}</p>
          </div>
        )}
        {state.kind === "working" && (
          <>
            <List className={CARD} aria-hidden>
              <li className={`${ROW} items-center`}>
                <Skeleton className="size-10 shrink-0" />
                <span className="flex flex-1 flex-col gap-2">
                  <Skeleton className="h-3 w-3/5" />
                  <Skeleton className="h-2.5 w-2/5" />
                </span>
              </li>
            </List>
            <p role="status" className="body my-0 text-text-muted">{t("voice.working")}</p>
          </>
        )}
        {/* Polite, always in the page, so a change of state is read out without moving focus. */}
        <p role="status" aria-live="polite" className="sr-only">
          {state.kind === "applying" && t("voice.applying")}
          {timer.kind === "running" && state.kind === "review" && t("voice.timer.inSr", { count: seconds(timer.total) })}
        </p>
        {residentsFailed && (
          <Banner tone="danger" action={<Button size="sm" variant="ghost" onClick={() => void residents.refetch()}>{t("voice.retry")}</Button>}>
            {t("voice.residents.failed")}
          </Banner>
        )}
        {review && actions.length === 0 && <p className="body my-0 text-text-muted">{t("voice.empty")}</p>}
        {review && actions.length > 0 && (
          // A tap or the focus landing in the list pauses the timer, for keyboard and screen reader users too.
          <List className={CARD} onPointerDown={voice.pauseList} onFocus={voice.pauseList}>
            {actions.map((action, index) => (
              <li key={index} className={action.kind === "choice" || (action.kind === "record" && openSlots(action).length > 0) ? "flex flex-col" : undefined}>
                {action.kind === "choice" ? (
                  <Pick ask={t(choiceAsk(action))}>
                    {action.candidates.map((candidate, c) => {
                      const { name, hint } = pickOption(candidate, t, locale, who);
                      return (
                        // Buttons, not radios: an arrow key in a radio group would pick, and a pick cannot be switched.
                        <button key={c} type="button" className={PICK} onClick={() => voice.choose(index, c)}>
                          <span className="flex min-w-0 flex-1 flex-col [overflow-wrap:anywhere]">
                            {name}
                            {hint && <span className="caption font-normal text-text-muted">{hint}</span>}
                          </span>
                          <PickMark />
                        </button>
                      );
                    })}
                  </Pick>
                ) : (
                  // The Completion of an open person is only the question, as "Com quem?" is drawn.
                  action.kind === "record" && openSlots(action).length > 0 ? (
                    <PersonPick action={action} slot={openSlots(action)[0]!} people={people} onPick={(id) => voice.choosePerson(index, openSlots(action)[0]!, id)} />
                  ) : (
                    <ActionRow action={action} words={row(action)} recorded={isRecorded(action)} remove={isRecorded(action) ? null : <RemoveButton label={t("voice.remove", { action: label(action) })} onClick={() => voice.remove(index)} />} />
                  )
                )}
              </li>
            ))}
            {review.notUnderstood.map((words, index) => {
              const quote = t("voice.quote", { words });
              return (
                <li key={`${index}-${words}`}>
                  <div className={ROW}>
                    <span aria-hidden className={`${TILE} bg-surface-hover text-text-muted`}>
                      <TriangleAlert className="size-4" />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="body-strong">{t("voice.notUnderstood")}</span>
                      <span className="caption text-text-muted [overflow-wrap:anywhere]">{quote}</span>
                    </span>
                    <RemoveButton label={t("voice.remove", { action: `${t("voice.notUnderstood")} ${quote}` })} onClick={() => voice.removeQuote(index)} />
                  </div>
                </li>
              );
            })}
          </List>
        )}
        {timer.kind === "stopped" && actions.length > 0 && <p role="status" className="body my-0 text-text-muted">{t("voice.timer.stoppedNote")}</p>}
        {state.kind === "applying" && <ActionList actions={state.actions} row={row} />}
        {state.kind === "results" && (
          <>
            <List className={CARD}>
              {state.actions.map((action, index) => {
                const result = state.results[index];
                const failed = result?.kind === "failed" ? result : null;
                const words = row(action);
                return (
                  <li key={index} className={ROW}>
                    <span className={`${TILE} ${failed ? "bg-danger-soft text-danger" : "bg-brand-soft text-brand"}`}>
                      {failed ? <TriangleAlert aria-hidden="true" className="size-4" /> : <Check aria-hidden="true" className="size-4" />}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className={`body-strong [overflow-wrap:anywhere] ${failed ? "text-danger" : ""}`}>{words.verb}</span>
                      <span className="caption text-text-muted [overflow-wrap:anywhere]">{`${words.meta} · ${t(failed ? failureKey(action, failed.reason) : action.kind === "refuse" ? "voice.result.refused" : "voice.result.ok")}`}</span>
                    </span>
                  </li>
                );
              })}
            </List>
            <p role="status" className="body my-0 text-text-muted">
              {[
                t("voice.results.done", { count: state.results.filter((r) => r.kind === "ok").length }),
                ...(failedCount > 0 ? [t("voice.results.failed", { count: failedCount }), t("voice.results.restart")] : []),
              ].join(" ")}
            </p>
          </>
        )}
        {state.kind === "message" && <MessageBanner message={state.message} />}
      </div>
    </Sheet>
  );
}

function MessageBanner({ message }: { message: VoiceMessage }) {
  const { t } = useI18n();
  const note = NOTE[message];
  return (
    <Banner tone={message === "limit" ? "warning" : "danger"} icon={message === "limit" ? Clock : undefined}>
      {t(MESSAGE[message])}
      {note && <span className="block text-text-muted">{t(note)}</span>}
    </Banner>
  );
}

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button variant="secondary" size="sm" onClick={onClick} className="size-control-sm! shrink-0 self-center rounded-full border-transparent bg-surface-hover px-0">
      <X className="size-4" aria-hidden />
      <span className="sr-only">{label}</span>
    </Button>
  );
}

const PickMark = () => <Circle aria-hidden className="size-5 shrink-0 text-text-muted" />;

/** The question of a pick, then its options. As on the artboard it has no remove button: speaking again or Cancelar is the way out. */
function Pick({ ask, children }: { ask: string; children: React.ReactNode }) {
  return (
    <fieldset className="m-0 min-w-0 border-0 p-4">
      <legend className="sr-only">{ask}</legend>
      <p className="body-strong mt-0 mb-2">{ask}</p>
      <div className="flex flex-col gap-2">{children}</div>
    </fieldset>
  );
}

/** Who did it, among the Residents the Home holds. Buttons with an Avatar, like the Chore pick. */
function PersonPick({ action, slot, people, onPick }: { action: Extract<PlainAction, { kind: "record" }>; slot: number; people: Resident[]; onPick: (id: string) => void }) {
  const { t } = useI18n();
  const options = slotOptions(action, slot, people.map((r) => r.id)).flatMap((id) => people.find((r) => r.id === id) ?? []);
  return (
    <fieldset className="m-0 min-w-0 border-0 p-4">
      <legend className="sr-only">{t("voice.ask.person")}</legend>
      <p aria-hidden className="body-strong mt-0 mb-2">{t("voice.ask.person")}</p>
      <div className="flex flex-col gap-2">
        {options.map((resident) => (
          <button key={resident.id} type="button" className={PICK} onClick={() => onPick(resident.id)}>
            <Avatar resident={resident} />
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{resident.name}</span>
            <PickMark />
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function ActionRow({ action, words, recorded, remove }: { action: PlainAction; words: { verb: string; meta: string }; recorded: boolean; remove: React.ReactNode }) {
  const Icon = recorded ? Check : ICONS[action.kind];
  const tone = recorded || action.kind === "refuse" ? "bg-surface-hover text-text-muted" : "bg-brand-soft text-brand";
  return (
    <div className={ROW}>
      <span aria-hidden className={`${TILE} ${tone}`}>
        <Icon className="size-4" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className={`body-strong [overflow-wrap:anywhere] ${recorded ? "text-text-muted" : ""}`}>{words.verb}</span>
        <span className="caption text-text-muted [overflow-wrap:anywhere]">{words.meta}</span>
      </span>
      {remove}
    </div>
  );
}

/** The actions being applied: the rows as they were, with no way to change them. */
function ActionList({ actions, row }: { actions: PlainAction[]; row: (a: PlainAction) => { verb: string; meta: string } }) {
  return (
    <List className={CARD}>
      {actions.map((action, index) => (
        <li key={index}><ActionRow action={action} words={row(action)} recorded={false} remove={null} /></li>
      ))}
    </List>
  );
}
