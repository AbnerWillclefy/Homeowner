package ranks

import (
	"log/slog"
	"net/http"
	"time"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/identity"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/clock"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/httpx"
)

// rankResponse is the caller's rank on the Home's local date. Date is null
// without a Home. NextTier and ToNextTier are null at Diamond; ProtectedUntil
// is null when the tier is not protected.
type rankResponse struct {
	Date           *string `json:"date"`
	Points         int     `json:"points"`
	Tier           string  `json:"tier"`
	NextTier       *string `json:"nextTier"`
	ToNextTier     *int    `json:"toNextTier"`
	ProtectedUntil *string `json:"protectedUntil"`
	// SeenTier is the highest tier whose rank-up moment the caller has seen.
	SeenTier string `json:"seenTier"`
}

// Handler serves GET /me/rank, POST /me/rank/seen and GET /ranking.
type Handler struct {
	store *Store
	clock clock.Clock
	log   *slog.Logger
}

// NewHandler returns a Handler over store.
func NewHandler(store *Store, clk clock.Clock, log *slog.Logger) *Handler {
	return &Handler{store: store, clock: clk, log: log}
}

// Get answers the caller's points and tier. It only reads.
func (h *Handler) Get(w http.ResponseWriter, r *http.Request) {
	reading, err := h.store.Read(r.Context(), identity.CurrentUser(r.Context()).ID, h.clock.Now())
	if err != nil {
		httpx.InternalError(w, h.log, "ranks", err)
		return
	}
	seen, err := h.store.SeenTier(r.Context(), identity.CurrentUser(r.Context()).ID)
	if err != nil {
		httpx.InternalError(w, h.log, "ranks", err)
		return
	}
	s := reading.State
	res := rankResponse{Points: s.Points, Tier: s.Tier.String(), SeenTier: seen.String()}
	if reading.HasHome {
		date := reading.Today.Time().Format(time.DateOnly)
		res.Date = &date
	}
	if next, ok := s.Tier.Next(); ok {
		name, to := next.String(), next.Threshold()-s.Points
		res.NextTier, res.ToNextTier = &name, &to
	}
	if len(reading.Timeline) > 0 && s.Protected() {
		until := s.ProtectedUntil.Time().Format(time.DateOnly)
		res.ProtectedUntil = &until
	}
	httpx.WriteJSON(w, http.StatusOK, res)
}

// Seen answers POST /me/rank/seen: the caller saw the rank-up to the tier in
// the body. A tier above the current one is 409 tier_not_reached. It stores
// the higher of the stored and the given tier, so a drop and a climb back play
// no second moment; it takes the tier the client showed, not the current one,
// so a promotion between the read and the post is not swallowed.
func (h *Handler) Seen(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Tier string `json:"tier"`
	}
	if !httpx.DecodeBody(w, r, &body, 1<<10, true) {
		return
	}
	tier, ok := ParseTier(body.Tier)
	if !ok {
		httpx.WriteError(w, http.StatusBadRequest, "unknown tier")
		return
	}
	user := identity.CurrentUser(r.Context()).ID
	reading, err := h.store.Read(r.Context(), user, h.clock.Now())
	if err != nil {
		httpx.InternalError(w, h.log, "ranks", err)
		return
	}
	if tier > reading.State.Tier {
		httpx.WriteJSON(w, http.StatusConflict, map[string]string{"error": "tier not reached", "code": "tier_not_reached"})
		return
	}
	if err := h.store.MarkSeen(r.Context(), user, tier); err != nil {
		httpx.InternalError(w, h.log, "ranks", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// Ranking answers GET /ranking: the top RankingSize opted-in Users and the
// caller's own row, wherever it is. Opting out removes a User on the next read
// because nothing is cached.
func (h *Handler) Ranking(w http.ResponseWriter, r *http.Request) {
	entries, err := h.store.OptedIn(r.Context(), h.clock.Now())
	if err != nil {
		httpx.InternalError(w, h.log, "ranking", err)
		return
	}
	caller := identity.CurrentUser(r.Context()).ID
	res := rankingResponse{Rows: []rankingRow{}}
	position := 0
	for i, e := range entries {
		if i == 0 || e.State.Points != entries[i-1].State.Points {
			position = i + 1
		}
		row := rankingRow{Position: position, Nickname: e.Nickname, Tier: e.State.Tier.String(), Points: e.State.Points, You: e.UserID == caller}
		if i < RankingSize {
			res.Rows = append(res.Rows, row)
		}
		if row.You {
			res.Me = &row
		}
	}
	httpx.WriteJSON(w, http.StatusOK, res)
}
