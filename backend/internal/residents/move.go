package residents

import (
	"errors"
	"net/http"
	"time"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/chores"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/dayplan"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/identity"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/httpx"
)

type moveBody struct {
	CompletedAt *string   `json:"completedAt"`
	ResidentIDs *[]string `json:"residentIds"`
}

var moveErrors = []struct {
	err    error
	status int
	code   string
}{
	{dayplan.ErrCompletionNotFound, http.StatusNotFound, "completion not found"},
	{dayplan.ErrInFuture, http.StatusBadRequest, "in_future"},
	{dayplan.ErrTooOld, http.StatusBadRequest, "too_old"},
	{dayplan.ErrBeforeTask, http.StatusBadRequest, "before_task"},
	{dayplan.ErrWrongResidentCount, http.StatusBadRequest, "wrong_resident_count"},
	{dayplan.ErrNotAResident, http.StatusBadRequest, "not_a_resident"},
}

// MoveCompletion answers PATCH /home/completions/{id}: any Resident of the Home
// corrects a Completion's time, its Residents or both (ADR 0031) and gets their
// own detail back. It lives here and not in dayplan because its 200 is the
// Resident detail, which dayplan cannot render without an import cycle.
func (h *Handler) MoveCompletion(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if !chores.ValidID(id) {
		httpx.WriteError(w, http.StatusNotFound, "completion not found")
		return
	}
	var body moveBody
	if !httpx.DecodeBody(w, r, &body, 1<<10, true) {
		return
	}
	if body.CompletedAt == nil && body.ResidentIDs == nil {
		httpx.WriteError(w, http.StatusBadRequest, "nothing_to_change")
		return
	}
	var at *time.Time
	if body.CompletedAt != nil {
		t, err := time.Parse(time.RFC3339, *body.CompletedAt)
		if err != nil {
			httpx.WriteError(w, http.StatusBadRequest, "invalid_completed_at")
			return
		}
		at = &t
	}
	var ids []string
	if body.ResidentIDs != nil {
		ids = *body.ResidentIDs
		seen := map[string]bool{}
		for _, rid := range ids {
			if !chores.ValidID(rid) {
				httpx.WriteError(w, http.StatusBadRequest, "not_a_resident")
				return
			}
			if seen[rid] {
				httpx.WriteError(w, http.StatusBadRequest, "wrong_resident_count")
				return
			}
			seen[rid] = true
		}
	}
	m := identity.CurrentMembership(r.Context())
	err := h.mover.CorrectCompletion(r.Context(), m.Home.ID, id, at, ids, h.clock.Now())
	for _, e := range moveErrors {
		if errors.Is(err, e.err) {
			httpx.WriteError(w, e.status, e.code)
			return
		}
	}
	if err != nil {
		httpx.InternalError(w, h.log, "move completion", err)
		return
	}
	out, err := h.detail(r.Context(), m, m.ResidentID)
	if err != nil {
		httpx.InternalError(w, h.log, "move completion", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}
