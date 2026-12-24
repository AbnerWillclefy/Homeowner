package profile

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"slices"
	"strconv"
	"time"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/allocation"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/identity"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/clock"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/httpx"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/vocab"
)

// maxProfileBody is far above any valid profile body; it only bounds abuse.
const maxProfileBody = 4 * 1024

// weekdayNames are the wire keys for the Baseline, in time.Weekday order
// (0 = Sunday, as in the database).
var weekdayNames = [...]string{"sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"}

// DayPlan is what a new away period changes in today's plan. dayplan.Planner is one.
type DayPlan interface {
	GoAway(ctx context.Context, homeID, residentID string, now time.Time) error
}

// Handler serves the /me/profile, /me/baseline, /me/preferences and
// /me/restrictions and /me/away routes.
type Handler struct {
	store *Store
	plan  DayPlan
	clock clock.Clock
	log   *slog.Logger
}

// NewHandler returns a Handler over store.
func NewHandler(store *Store, plan DayPlan, clk clock.Clock, log *slog.Logger) *Handler {
	return &Handler{store: store, plan: plan, clock: clk, log: log}
}

// Get answers GET /me/profile.
func (h *Handler) Get(w http.ResponseWriter, r *http.Request) {
	p, err := h.store.Load(r.Context(), identity.CurrentUser(r.Context()).ID)
	if err != nil {
		httpx.InternalError(w, h.log, "load profile", err)
		return
	}
	baseline := make(map[string]*int, len(weekdayNames))
	for i, name := range weekdayNames {
		baseline[name] = nil
		if points, ok := p.Baseline[time.Weekday(i)]; ok {
			baseline[name] = &points
		}
	}
	// Restrictions come back in the order of GET /demands.
	demands := vocab.Demands()
	restrictions := make([]string, 0, len(p.Restrictions))
	for _, d := range demands {
		if slices.Contains(p.Restrictions, d) {
			restrictions = append(restrictions, d)
		}
	}
	// away is the current or upcoming away period, or null; past ones are never shown.
	var away any
	period, err := h.store.Away(r.Context(), identity.CurrentUser(r.Context()).ID, h.clock.Now())
	if err != nil {
		httpx.InternalError(w, h.log, "load away", err)
		return
	}
	if period != nil {
		away = map[string]string{"startsOn": dateText(period.StartsOn), "endsOn": dateText(period.EndsOn)}
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"baseline":     baseline,
		"preferences":  p.Preferences,
		"restrictions": restrictions,
		"away":         away,
	})
}

func dateText(d allocation.Date) string { return d.Time().Format(time.DateOnly) }

// SetAway answers PUT /me/away: it makes the body's Home-local dates the
// User's current or upcoming away period. 409 when it ends before it starts or
// starts in the past (a running period may keep its start to change its end).
// A period that covers today also returns today's proposed Tasks to the pool.
func (h *Handler) SetAway(w http.ResponseWriter, r *http.Request) {
	var body struct {
		StartsOn string `json:"startsOn"`
		EndsOn   string `json:"endsOn"`
	}
	if !httpx.DecodeBody(w, r, &body, maxProfileBody, true) {
		return
	}
	from, errFrom := time.Parse(time.DateOnly, body.StartsOn)
	to, errTo := time.Parse(time.DateOnly, body.EndsOn)
	if errFrom != nil || errTo != nil {
		httpx.WriteError(w, http.StatusBadRequest, "startsOn and endsOn must be dates as YYYY-MM-DD")
		return
	}
	now := h.clock.Now()
	err := h.store.SetAway(r.Context(), identity.CurrentUser(r.Context()).ID, Period{allocation.DateOf(from), allocation.DateOf(to)}, now)
	if err == nil {
		// Not in one transaction with the period: saving the same dates again repeats it safely.
		m := identity.CurrentMembership(r.Context())
		err = h.plan.GoAway(r.Context(), m.Home.ID, m.ResidentID, now)
	}
	switch {
	case errors.Is(err, ErrAwayEndBeforeStart):
		httpx.WriteError(w, http.StatusConflict, "away_end_before_start")
	case errors.Is(err, ErrAwayStartInPast):
		httpx.WriteError(w, http.StatusConflict, "away_start_in_past")
	case err != nil:
		httpx.InternalError(w, h.log, "set away", err)
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}

// ClearAway answers DELETE /me/away; with no period it is a no-op.
func (h *Handler) ClearAway(w http.ResponseWriter, r *http.Request) {
	if err := h.store.ClearAway(r.Context(), identity.CurrentUser(r.Context()).ID, h.clock.Now()); err != nil {
		httpx.InternalError(w, h.log, "clear away", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// SetBaseline sets or clears the Baseline of the weekdays in the body and
// leaves the others alone, so a stale screen cannot erase a day. A number sets
// the day, null clears it.
func (h *Handler) SetBaseline(w http.ResponseWriter, r *http.Request) {
	var body map[string]json.RawMessage
	if !httpx.DecodeBody(w, r, &body, maxProfileBody, true) {
		return
	}
	if len(body) == 0 {
		httpx.WriteError(w, http.StatusBadRequest, "baseline must name at least one weekday")
		return
	}
	set := map[time.Weekday]int{}
	var cleared []time.Weekday
	for key, raw := range body {
		day := slices.Index(weekdayNames[:], key)
		if day < 0 {
			httpx.WriteError(w, http.StatusBadRequest, fmt.Sprintf("%s is not a weekday; use sunday to saturday", key))
			return
		}
		if string(raw) == "null" {
			cleared = append(cleared, time.Weekday(day))
			continue
		}
		points, err := strconv.Atoi(string(raw))
		if err != nil || points < 0 || points > MaxBaseline {
			httpx.WriteError(w, http.StatusBadRequest, fmt.Sprintf("%s must be an integer from 0 to %d, or null to clear it", key, MaxBaseline))
			return
		}
		set[time.Weekday(day)] = points
	}
	if err := h.store.SetBaseline(r.Context(), identity.CurrentUser(r.Context()).ID, set, cleared); err != nil {
		httpx.InternalError(w, h.log, "set baseline", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// SetPreference sets the signed-in User's Preference for a Category; neutral
// removes it. An unknown Category is a 404, not a 400: it is a path that does
// not exist.
func (h *Handler) SetPreference(w http.ResponseWriter, r *http.Request) {
	category := r.PathValue("category")
	if !vocab.IsCategory(category) {
		httpx.WriteError(w, http.StatusNotFound, "unknown category")
		return
	}
	var body struct {
		Preference string `json:"preference"`
	}
	if !httpx.DecodeBody(w, r, &body, maxProfileBody, true) {
		return
	}
	switch body.Preference {
	case Like, Neutral, Dislike:
	default:
		httpx.WriteError(w, http.StatusBadRequest, "preference must be one of like, neutral, dislike")
		return
	}
	if err := h.store.SetPreference(r.Context(), identity.CurrentUser(r.Context()).ID, category, body.Preference); err != nil {
		httpx.InternalError(w, h.log, "set preference", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// AddRestriction answers PUT /me/restrictions/{demand}.
func (h *Handler) AddRestriction(w http.ResponseWriter, r *http.Request) {
	h.changeRestriction(w, r, h.store.AddRestriction, "add restriction")
}

// RemoveRestriction answers DELETE /me/restrictions/{demand}.
func (h *Handler) RemoveRestriction(w http.ResponseWriter, r *http.Request) {
	h.changeRestriction(w, r, h.store.RemoveRestriction, "remove restriction")
}

// changeRestriction is the shared shape of adding and removing a Restriction
// on the Demand in the path; both are idempotent.
func (h *Handler) changeRestriction(w http.ResponseWriter, r *http.Request, change func(ctx context.Context, userID, demand string) error, what string) {
	demand := r.PathValue("demand")
	if !vocab.IsDemand(demand) {
		httpx.WriteError(w, http.StatusNotFound, "unknown demand")
		return
	}
	if err := change(r.Context(), identity.CurrentUser(r.Context()).ID, demand); err != nil {
		httpx.InternalError(w, h.log, what, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
