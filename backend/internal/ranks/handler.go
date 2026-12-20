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
}

// Handler serves GET /me/rank.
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
	s := reading.State
	res := rankResponse{Points: s.Points, Tier: s.Tier.String()}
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
