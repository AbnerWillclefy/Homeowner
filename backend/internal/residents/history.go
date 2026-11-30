package residents

import (
	"context"
	"encoding/base64"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/allocation"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/chores"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/dayplan"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/identity"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/httpx"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/users"
)

// historyPage is the fixed page size of GET /home/completions.
const historyPage = 50

// historyResponse is GET /home/completions on the wire.
type historyResponse struct {
	// Date is today in the Home's time zone, as YYYY-MM-DD.
	Date    string         `json:"date"`
	Entries []historyEntry `json:"entries"`
	// Next is the opaque cursor of the next page; null on the last one.
	Next *string `json:"next"`
}

// historyEntry is one Completion of the Home's history.
type historyEntry struct {
	ID        string `json:"id"`
	ChoreID   string `json:"choreId"`
	ChoreName string `json:"choreName"`
	// Category is the Category id of the Chore.
	Category string `json:"category"`
	// People is the Chore's current number of people, 1 or 2.
	People int `json:"people"`
	// CompletedAt is the UTC instant, RFC 3339; CompletedOn the Home-local date.
	CompletedAt string `json:"completedAt"`
	CompletedOn string `json:"completedOn"`
	// Residents are the Residents named on it; [] when all of them left.
	Residents []historyResident `json:"residents"`
	// Editable is true when CompletedOn is within the last 30 local days (ADR 0018).
	Editable bool `json:"editable"`
}

// historyResident is a Resident named on a Completion.
type historyResident struct {
	ID         string  `json:"id"`
	Name       string  `json:"name"`
	PhotoURL   *string `json:"photoUrl"`
	Initials   string  `json:"initials"`
	AvatarTone string  `json:"avatarTone"`
}

// historyFilter is what a page is narrowed by; a nil field does not narrow.
type historyFilter struct {
	Resident, Chore, Category *string
	// BeforeAt and BeforeID are the cursor: only Completions older than this
	// (time, id) pair. Nil BeforeAt means the first page.
	BeforeAt *time.Time
	BeforeID *string
}

// historyRow is a Completion as the store reads it.
type historyRow struct {
	ID, ChoreID, ChoreName, Category string
	People                           int
	CompletedAt                      time.Time
	CompletedOn                      time.Time
}

// History answers GET /home/completions: the Home's Completions, newest first,
// 50 to a page, by keyset on (completedAt, id) so a deep page costs what the
// first does. It runs two queries per page, whatever the number of entries.
func (h *Handler) History(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	f := historyFilter{Resident: optional(q.Get("resident")), Chore: optional(q.Get("chore")), Category: optional(q.Get("category"))}
	for _, id := range []*string{f.Resident, f.Chore} {
		if id != nil && !chores.ValidID(*id) {
			httpx.WriteError(w, http.StatusBadRequest, "invalid_filter")
			return
		}
	}
	if c := q.Get("before"); c != "" {
		at, id, ok := decodeCursor(c)
		if !ok {
			httpx.WriteError(w, http.StatusBadRequest, "invalid_cursor")
			return
		}
		f.BeforeAt, f.BeforeID = &at, &id
	}
	m := identity.CurrentMembership(r.Context())
	today, err := dayplan.LocalDate(m.Home.Timezone, h.clock.Now())
	if err != nil {
		httpx.InternalError(w, h.log, "completion history", err)
		return
	}
	rows, err := h.store.History(r.Context(), m.Home.ID, f)
	if err != nil {
		httpx.InternalError(w, h.log, "completion history", err)
		return
	}
	out := historyResponse{Date: today.Time().Format(time.DateOnly), Entries: []historyEntry{}}
	if len(rows) > historyPage {
		rows = rows[:historyPage]
		c := encodeCursor(rows[historyPage-1])
		out.Next = &c
	}
	ids := make([]string, len(rows))
	for i, k := range rows {
		ids[i] = k.ID
	}
	named := map[string][]historyResident{}
	if len(ids) > 0 {
		if named, err = h.completionResidents(r.Context(), ids); err != nil {
			httpx.InternalError(w, h.log, "completion history", err)
			return
		}
	}
	for _, k := range rows {
		rs := named[k.ID]
		if rs == nil {
			rs = []historyResident{}
		}
		out.Entries = append(out.Entries, historyEntry{
			ID: k.ID, ChoreID: k.ChoreID, ChoreName: k.ChoreName, Category: k.Category, People: k.People,
			CompletedAt: k.CompletedAt.UTC().Format(time.RFC3339), CompletedOn: k.CompletedOn.Format(time.DateOnly),
			Residents: rs, Editable: allocation.DateOf(k.CompletedOn) >= today-(windowDays-1),
		})
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// completionResidents builds the Residents named on each Completion id.
func (h *Handler) completionResidents(ctx context.Context, ids []string) (map[string][]historyResident, error) {
	rows, err := h.store.ResidentsOf(ctx, ids)
	if err != nil {
		return nil, err
	}
	out := map[string][]historyResident{}
	for _, n := range rows {
		out[n.CompletionID] = append(out[n.CompletionID], historyResident{
			ID: n.ID, Name: n.Name, PhotoURL: h.photoURL(n.PhotoKey),
			Initials: users.Initials(n.Name), AvatarTone: users.AvatarTone(n.UserID),
		})
	}
	return out, nil
}

// optional is nil for an empty query value.
func optional(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

// encodeCursor is base64url, unpadded, of "<completed_at RFC3339Nano UTC>|<id>".
func encodeCursor(k historyRow) string {
	return base64.RawURLEncoding.EncodeToString([]byte(k.CompletedAt.UTC().Format(time.RFC3339Nano) + "|" + k.ID))
}

// decodeCursor reverses encodeCursor; ok is false for anything else.
func decodeCursor(c string) (at time.Time, id string, ok bool) {
	raw, err := base64.RawURLEncoding.DecodeString(c)
	if err != nil {
		return
	}
	ts, id, found := strings.Cut(string(raw), "|")
	if !found || !chores.ValidID(id) {
		return time.Time{}, "", false
	}
	if at, err = time.Parse(time.RFC3339Nano, ts); err != nil {
		return time.Time{}, "", false
	}
	return at, id, true
}

// History reads one page of the Home's Completions, newest first, with one row
// more than a page so the caller knows whether another follows. Keyset, never
// OFFSET: the row-value comparison walks completions_home_id_completed_at_idx.
func (s *Store) History(ctx context.Context, homeID string, f historyFilter) ([]historyRow, error) {
	rows, err := s.db.Query(ctx, `
		SELECT k.id, c.id, c.name, c.category, c.people, k.completed_at, k.completed_on
		FROM completions k
		JOIN tasks t ON t.id = k.task_id
		JOIN chores c ON c.id = t.chore_id
		WHERE k.home_id = $1
		  AND ($2::uuid IS NULL OR c.id = $2)
		  AND ($3::text IS NULL OR c.category = $3)
		  AND ($4::uuid IS NULL OR EXISTS (
		        SELECT 1 FROM completion_residents cr WHERE cr.completion_id = k.id AND cr.resident_id = $4))
		  AND ($5::timestamptz IS NULL OR (k.completed_at, k.id) < ($5, $6::uuid))
		ORDER BY k.completed_at DESC, k.id DESC
		LIMIT $7`, homeID, f.Chore, f.Category, f.Resident, f.BeforeAt, f.BeforeID, historyPage+1)
	if err != nil {
		return nil, fmt.Errorf("completion history: %w", err)
	}
	defer rows.Close()
	var out []historyRow
	for rows.Next() {
		var k historyRow
		if err := rows.Scan(&k.ID, &k.ChoreID, &k.ChoreName, &k.Category, &k.People, &k.CompletedAt, &k.CompletedOn); err != nil {
			return nil, fmt.Errorf("completion history: %w", err)
		}
		out = append(out, k)
	}
	return out, rows.Err()
}

// namedResident is a Resident named on a Completion.
type namedResident struct {
	CompletionID string
	Member
}

// ResidentsOf reads the Residents named on each of the Completions, in joining
// order. A Resident who left has no row, so a Completion may have none.
func (s *Store) ResidentsOf(ctx context.Context, completionIDs []string) ([]namedResident, error) {
	rows, err := s.db.Query(ctx, `
		SELECT cr.completion_id, r.id, u.id, u.display_name, u.email, u.photo_key
		FROM completion_residents cr
		JOIN residents r ON r.id = cr.resident_id
		JOIN users u ON u.id = r.user_id
		WHERE cr.completion_id = ANY($1::uuid[])
		ORDER BY r.created_at, r.id`, completionIDs)
	if err != nil {
		return nil, fmt.Errorf("completion residents: %w", err)
	}
	defer rows.Close()
	var out []namedResident
	for rows.Next() {
		var n namedResident
		var displayName *string
		var email string
		if err := rows.Scan(&n.CompletionID, &n.ID, &n.UserID, &displayName, &email, &n.PhotoKey); err != nil {
			return nil, fmt.Errorf("completion residents: %w", err)
		}
		n.Name = identity.ShownName(displayName, email)
		out = append(out, n)
	}
	return out, rows.Err()
}
