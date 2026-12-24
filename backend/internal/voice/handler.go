package voice

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/allocation"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/chores"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/dayplan"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/identity"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/llmalloc"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/clock"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/httpx"
)

const (
	maxBody        = 16 << 10
	maxTranscript  = 500
	maxModelTokens = 1024
	maxHistory     = 4
)

// callTimeout bounds one model call. shortcut: fixed 10s voice deadline, move
// to config if staging shows it is wrong.
var callTimeout = 10 * time.Second

// Handler serves POST /home/voice/interpret.
type Handler struct {
	client llmalloc.Client
	store  *Store
	model  string
	clock  clock.Clock
	log    *slog.Logger
}

// NewHandler returns a Handler. A nil client means voice is off. model is
// what an event row records when the call reported no Usage.
func NewHandler(client llmalloc.Client, store *Store, model string, clk clock.Clock, log *slog.Logger) *Handler {
	return &Handler{client: client, store: store, model: model, clock: clk, log: log}
}

// RequireConfigured wraps a handler so it answers 503 when voice is off.
func (h *Handler) RequireConfigured(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if h.client == nil {
			httpx.WriteError(w, http.StatusServiceUnavailable, "voice not configured")
			return
		}
		next(w, r)
	}
}

// validTranscript reports whether s, trimmed, may be sent to the model.
func validTranscript(s string) bool {
	n := utf8.RuneCountInString(s)
	return n > 0 && n <= maxTranscript && !strings.ContainsFunc(s, unicode.IsControl)
}

// Interpret answers POST /home/voice/interpret. It never writes a Chore and
// never logs or stores the transcript.
func (h *Handler) Interpret(w http.ResponseWriter, r *http.Request) {
	var body interpretRequest
	if !httpx.DecodeBody(w, r, &body, maxBody, true) {
		return
	}
	transcript := strings.TrimSpace(body.Transcript)
	if !validTranscript(transcript) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_transcript")
		return
	}
	if body.Locale != "pt-BR" && body.Locale != "en-US" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_locale")
		return
	}
	if len(body.History) > maxHistory {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_history")
		return
	}
	for i := range body.History {
		h := &body.History[i]
		h.Transcript = strings.TrimSpace(h.Transcript)
		if !validTranscript(h.Transcript) {
			httpx.WriteError(w, http.StatusBadRequest, "invalid_history")
			return
		}
	}

	ctx := r.Context()
	home := identity.CurrentMembership(ctx).Home
	loc, err := time.LoadLocation(home.Timezone)
	if err != nil {
		httpx.InternalError(w, h.log, "voice home timezone", err)
		return
	}
	stored, err := chores.ListIn(ctx, h.store.db, home.ID)
	if err != nil {
		httpx.InternalError(w, h.log, "voice chores", err)
		return
	}

	now := h.clock.Now()
	view, err := h.store.plan.Today(ctx, home.ID, home.Timezone, identity.CurrentMembership(ctx).ResidentID, now)
	if err != nil {
		httpx.InternalError(w, h.log, "voice day plan", err)
		return
	}
	today, err := dayplan.LocalDate(home.Timezone, now)
	if err != nil {
		httpx.InternalError(w, h.log, "voice home timezone", err)
		return
	}
	rs, err := h.store.residents(ctx, home.ID)
	if err != nil {
		httpx.InternalError(w, h.log, "voice residents", err)
		return
	}
	recorded, err := h.store.recordedSince(ctx, home.ID, today-maxDaysAgo)
	if err != nil {
		httpx.InternalError(w, h.log, "voice completions", err)
		return
	}
	last, err := h.store.lastDone(ctx, home.ID)
	if err != nil {
		httpx.InternalError(w, h.log, "voice last completions", err)
		return
	}
	sc := scene{chores: stored, tasks: taskRefs(view), residents: rs, speaker: identity.CurrentMembership(ctx).ResidentID,
		today: today, heldBy: heldBy(view), recorded: recorded, lastDone: last}
	sc.pending = sc.pendingRecords(body.History)

	// Reserved after the reads and right before the call: a failed read costs
	// nothing, a failed call costs one.
	day := allocation.DateOf(now.In(loc))
	calls, ok, err := reserveCall(ctx, h.store.db, identity.CurrentUser(ctx).ID, day, DailyLimit)
	if err != nil {
		httpx.InternalError(w, h.log, "voice reserve", err)
		return
	}
	if !ok {
		h.store.record(ctx, h.log, home.ID, h.model, event{now: now, day: day.Time(), outcome: "skipped_cap"})
		httpx.WriteError(w, http.StatusTooManyRequests, "voice_daily_limit")
		return
	}

	callCtx, cancel := context.WithTimeout(ctx, callTimeout)
	start := time.Now()
	raw, usage, err := h.client.Complete(callCtx, llmalloc.Request{
		System: systemPrompt, User: userMessage(body.Locale, transcript, sc, body.History),
		MaxTokens: maxModelTokens, Tools: tools(),
	})
	cancel()
	ev := event{now: now, day: day.Time(), usage: usage, latency: time.Since(start), called: true}
	var toolCalls []llmalloc.ToolCall
	if err == nil {
		if toolCalls, err = decodeTools(raw); err != nil {
			err = llmalloc.ErrInvalidResponse
		}
	}
	if err != nil {
		status := http.StatusBadGateway
		switch {
		case errors.Is(err, context.DeadlineExceeded):
			ev.outcome, status = "timeout", http.StatusGatewayTimeout
		case errors.Is(err, llmalloc.ErrInvalidResponse):
			ev.outcome = "invalid_response"
		default:
			ev.outcome = "error"
		}
		h.store.record(ctx, h.log, home.ID, h.model, ev)
		h.log.Warn("voice call failed", "outcome", ev.outcome)
		httpx.WriteError(w, status, "voice_unavailable")
		return
	}

	st, actions, quotes := interpretCalls(toolCalls, transcript, sc)
	ev.outcome, ev.sent, ev.accepted = "accepted", len(toolCalls), len(actions)
	h.store.record(ctx, h.log, home.ID, h.model, ev)
	httpx.WriteJSON(w, http.StatusOK, Response{Status: st, Actions: actions, Remaining: DailyLimit - calls, NotUnderstood: quotes})
}

// Allowance answers GET /home/voice: the calls left today, from the row
// Interpret reserves from. It never calls the model.
func (h *Handler) Allowance(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	day, err := dayplan.LocalDate(identity.CurrentMembership(ctx).Home.Timezone, h.clock.Now())
	if err != nil {
		httpx.InternalError(w, h.log, "voice home timezone", err)
		return
	}
	used, err := usedCalls(ctx, h.store.db, identity.CurrentUser(ctx).ID, day)
	if err != nil {
		httpx.InternalError(w, h.log, "voice allowance", err)
		return
	}
	// Clamped: DailyLimit may be lowered while a row holds more calls.
	httpx.WriteJSON(w, http.StatusOK, allowanceResponse{Remaining: max(DailyLimit-used, 0), Limit: DailyLimit})
}
