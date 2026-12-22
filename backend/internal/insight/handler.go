package insight

import (
	"fmt"
	"log/slog"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/allocation"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/explain"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/identity"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/clock"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/httpx"
)

// historyPage is the fixed page size of GET /home/insights.
const historyPage = 50

// Entry is one insight on the wire, the same for the current read and for each
// history entry. It carries nothing of other Residents and no ids: the caller's
// own row is the only one any route reads.
type Entry struct {
	// WeekStart is the Monday of the week read and WeekEnd its Sunday, as
	// YYYY-MM-DD in the Home's time zone. WeekStart is the key of the row for
	// the dismiss route.
	WeekStart string `json:"weekStart"`
	WeekEnd   string `json:"weekEnd"`
	// Summary and Recommendation hold both locales, like the Day Plan's
	// explanation: {"en-US": ..., "pt-BR": ...}.
	Summary        explain.Texts `json:"summary"`
	Recommendation explain.Texts `json:"recommendation"`
	// Dismissed is true once the Resident dismissed it, on any device.
	Dismissed bool `json:"dismissed"`
	// CreatedAt is when the job claimed the row, an RFC 3339 UTC instant.
	CreatedAt string `json:"createdAt"`
}

// historyResponse is GET /home/insights on the wire.
type historyResponse struct {
	Entries []Entry `json:"entries"`
	// Next is the weekStart of the last entry, to send back as ?before=; null
	// on the last page.
	Next *string `json:"next"`
}

// Handler serves the insight routes of a Resident (behind requireResident).
type Handler struct {
	db    *pgxpool.Pool
	clock clock.Clock
	log   *slog.Logger
}

// NewHandler returns a Handler over db.
func NewHandler(db *pgxpool.Pool, clk clock.Clock, log *slog.Logger) *Handler {
	return &Handler{db: db, clock: clk, log: log}
}

// Current answers GET /home/insights/current: the caller's insight for the
// week WeekOf gives on the Home's local date, as an Entry, or the JSON value
// null when it is not written yet, failed (null texts) or was dismissed. On a
// Monday before the Home's Allocation time that is still last week's row,
// which the job has not written, so the answer is null until it runs.
func (h *Handler) Current(w http.ResponseWriter, r *http.Request) {
	m := identity.CurrentMembership(r.Context())
	loc, err := time.LoadLocation(m.Home.Timezone)
	if err != nil {
		httpx.InternalError(w, h.log, "current insight", fmt.Errorf("timezone %q: %w", m.Home.Timezone, err))
		return
	}
	start, _ := WeekOf(allocation.DateOf(h.clock.Now().In(loc)))
	rows, err := h.read(r, m.ResidentID, `AND week_start = $2 AND dismissed_at IS NULL`, start.Time(), 1)
	if err != nil {
		httpx.InternalError(w, h.log, "current insight", err)
		return
	}
	if len(rows) == 0 {
		httpx.WriteJSON(w, http.StatusOK, nil)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, rows[0])
}

// History answers GET /home/insights?before=YYYY-MM-DD: the caller's insights
// with text, dismissed ones included, newest first, 50 to a page. before is the
// previous page's next: only weeks starting earlier are returned. week_start is
// unique per Resident, so the cursor is the date itself (keyset, not OFFSET).
// A malformed before is 400 invalid_cursor.
func (h *Handler) History(w http.ResponseWriter, r *http.Request) {
	var before any // nil: the first page
	if c := r.URL.Query().Get("before"); c != "" {
		d, err := time.Parse(time.DateOnly, c)
		if err != nil {
			httpx.WriteError(w, http.StatusBadRequest, "invalid_cursor")
			return
		}
		before = d
	}
	m := identity.CurrentMembership(r.Context())
	rows, err := h.read(r, m.ResidentID, `AND ($2::date IS NULL OR week_start < $2)`, before, historyPage+1)
	if err != nil {
		httpx.InternalError(w, h.log, "insight history", err)
		return
	}
	out := historyResponse{Entries: rows}
	if len(rows) > historyPage {
		out.Entries = rows[:historyPage]
		out.Next = &out.Entries[historyPage-1].WeekStart
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// Dismiss answers POST /home/insights/{weekStart}/dismiss with 204: it sets the
// dismissal time of the caller's own row for that week, once. A second call is
// 204 too and keeps the first time. 404 not_found covers another Resident's
// row, an unknown week and a failed attempt alike, so a row cannot be probed;
// a malformed date is 400 invalid_week. There is no way to undo it.
func (h *Handler) Dismiss(w http.ResponseWriter, r *http.Request) {
	week, err := time.Parse(time.DateOnly, r.PathValue("weekStart"))
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_week")
		return
	}
	m := identity.CurrentMembership(r.Context())
	tag, err := h.db.Exec(r.Context(), `
		UPDATE weekly_insights SET dismissed_at = COALESCE(dismissed_at, $3)
		WHERE resident_id = $1 AND week_start = $2 AND summary_en IS NOT NULL`, m.ResidentID, week, h.clock.Now())
	if err != nil {
		httpx.InternalError(w, h.log, "dismiss insight", err)
		return
	}
	if tag.RowsAffected() == 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// read is the caller's rows with text, newest week first, narrowed by where
// (which may use $2), at most limit.
func (h *Handler) read(r *http.Request, residentID, where string, arg any, limit int) ([]Entry, error) {
	rows, err := h.db.Query(r.Context(), `
		SELECT week_start, summary_en, summary_pt, recommendation_en, recommendation_pt, dismissed_at IS NOT NULL, created_at
		FROM weekly_insights
		WHERE resident_id = $1 AND summary_en IS NOT NULL `+where+`
		ORDER BY week_start DESC LIMIT $3`, residentID, arg, limit)
	if err != nil {
		return nil, fmt.Errorf("read insights: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (e Entry, err error) {
		var week, created time.Time
		err = row.Scan(&week, &e.Summary.EnUS, &e.Summary.PtBR, &e.Recommendation.EnUS, &e.Recommendation.PtBR, &e.Dismissed, &created)
		e.WeekStart, e.WeekEnd = week.Format(time.DateOnly), week.AddDate(0, 0, 6).Format(time.DateOnly)
		e.CreatedAt = created.UTC().Format(time.RFC3339)
		return e, err
	})
	if err != nil {
		return nil, fmt.Errorf("read insights: %w", err)
	}
	if out == nil {
		out = []Entry{}
	}
	return out, nil
}
