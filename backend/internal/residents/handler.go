package residents

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"time"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/allocation"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/chores"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/dayplan"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/identity"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/clock"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/httpx"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/ranks"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/users"
)

// Tiers reads the ranks of many Users at once. ranks.Store is one.
type Tiers interface {
	ReadFor(ctx context.Context, userIDs []string, now time.Time) (map[string]ranks.Reading, error)
}

// Handler serves the /home/residents routes and the Home's Completion history.
type Handler struct {
	store    *Store
	tiers    Tiers
	mover    *dayplan.Planner
	photoURL func(*string) *string
	clock    clock.Clock
	log      *slog.Logger
}

// NewHandler returns a Handler. photoURL turns a stored photo key into its
// public URL (nil when photos are off).
func NewHandler(store *Store, tiers Tiers, mover *dayplan.Planner, photoURL func(*string) *string, clk clock.Clock, log *slog.Logger) *Handler {
	return &Handler{store: store, tiers: tiers, mover: mover, photoURL: photoURL, clock: clk, log: log}
}

// windowDays is how many local dates the detail covers: today and 29 before.
const windowDays = 30

// Get answers GET /home/residents/{id}: one Resident of the caller's Home with
// and the Completions of the last 30 local days, grouped by date.
// A malformed id is answered before any query, and every way of not finding
// the Resident (malformed, unknown, another Home, left) gives the same 404.
func (h *Handler) Get(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if !chores.ValidID(id) {
		httpx.WriteError(w, http.StatusNotFound, "resident not found")
		return
	}
	m := identity.CurrentMembership(r.Context())
	out, err := h.detail(r.Context(), m, id)
	if errors.Is(err, ErrNotFound) {
		httpx.WriteError(w, http.StatusNotFound, "resident not found")
		return
	}
	if err != nil {
		httpx.InternalError(w, h.log, "get resident", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// detail gathers everything the detail shows for Resident id of the caller's Home.
func (h *Handler) detail(ctx context.Context, m identity.Membership, id string) (detailResponse, error) {
	member, err := h.store.Find(ctx, m.Home.ID, id)
	if err != nil {
		return detailResponse{}, err
	}
	today, err := dayplan.LocalDate(m.Home.Timezone, h.clock.Now())
	if err != nil {
		return detailResponse{}, err
	}
	loc, err := time.LoadLocation(m.Home.Timezone)
	if err != nil {
		return detailResponse{}, err
	}
	ranked, err := h.tiers.ReadFor(ctx, []string{member.UserID}, h.clock.Now())
	if err != nil {
		return detailResponse{}, err
	}
	done, err := h.store.CompletionsBetween(ctx, m.Home.ID, id, (today - (windowDays - 1)).Time(), today.Time())
	if err != nil {
		return detailResponse{}, err
	}
	return detailResponse{
		Date: today.Time().Format(time.DateOnly), JoinedAt: member.JoinedAt.In(loc).Format(time.DateOnly), ID: member.ID, You: member.ID == m.ResidentID,
		Name: member.Name, PhotoURL: h.photoURL(member.PhotoKey),
		Initials:       users.Initials(member.Name),
		AvatarTone:     users.AvatarTone(member.UserID),
		Tier:           ranked[member.UserID].State.Tier.String(),
		DoneLast30Days: len(done),
		DoneLast7Days:  doneSince(done, today-6),
		Days:           groupByDay(done),
	}, nil
}

// doneSince counts the Completions dated from or after the Home-local date from.
func doneSince(done []Completion, from allocation.Date) int {
	n := 0
	for _, k := range done {
		if allocation.DateOf(k.CompletedOn) >= from {
			n++
		}
	}
	return n
}

// groupByDay groups Completions by local date. The rows arrive newest date
// first, so a new group starts whenever the date changes.
func groupByDay(done []Completion) []dayView {
	days := []dayView{}
	for _, k := range done {
		date := k.CompletedOn.Format(time.DateOnly)
		if n := len(days); n == 0 || days[n-1].Date != date {
			days = append(days, dayView{Date: date, Completions: []completionView{}})
		}
		with := make([]partnerView, 0, len(k.With))
		for _, p := range k.With {
			with = append(with, partnerView{ID: p.ID, Name: p.Name})
		}
		day := &days[len(days)-1]
		day.Completions = append(day.Completions, completionView{
			ID: k.ID, ChoreID: k.ChoreID, ChoreName: k.ChoreName, Category: k.Category,
			CompletedAt: k.CompletedAt.UTC().Format(time.RFC3339), With: with,
		})
	}
	return days
}

// List answers GET /home/residents: every Resident of the caller's Home, the
// caller first, then the others in joining order (never by tier), each with
// the name to show, their tier, and what they completed today. It only reads: it never plans. It costs a fixed number of queries, whatever the number of Residents.
func (h *Handler) List(w http.ResponseWriter, r *http.Request) {
	m := identity.CurrentMembership(r.Context())
	today, err := dayplan.LocalDate(m.Home.Timezone, h.clock.Now())
	if err != nil {
		httpx.InternalError(w, h.log, "list residents", err)
		return
	}
	roster, err := h.store.Roster(r.Context(), m.Home.ID, m.ResidentID)
	if err != nil {
		httpx.InternalError(w, h.log, "list residents", err)
		return
	}
	ids, userIDs := make([]string, len(roster)), make([]string, len(roster))
	for i, member := range roster {
		ids[i], userIDs[i] = member.ID, member.UserID
	}
	ranked, err := h.tiers.ReadFor(r.Context(), userIDs, h.clock.Now())
	if err != nil {
		httpx.InternalError(w, h.log, "list residents", err)
		return
	}
	done, err := h.store.DoneTodayFor(r.Context(), ids, today)
	if err != nil {
		httpx.InternalError(w, h.log, "list residents", err)
		return
	}
	out := listResponse{Date: today.Time().Format(time.DateOnly), Residents: make([]residentView, 0, len(roster))}
	for _, member := range roster {
		name := member.Name
		out.Residents = append(out.Residents, residentView{
			ID: member.ID, You: member.ID == m.ResidentID, Name: name,
			PhotoURL:   h.photoURL(member.PhotoKey),
			Initials:   users.Initials(name),
			AvatarTone: users.AvatarTone(member.UserID),
			Tier:       ranked[member.UserID].State.Tier.String(),
			DoneToday:  done[member.ID],
		})
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}
