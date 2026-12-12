package dayplan

import (
	"context"
	"errors"
	"net/http"
	"time"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/allocation"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/chores"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/identity"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/httpx"
)

// taskActionError maps a Day Plan action's error to its status and stable
// code. The code is the `error` the PWA switches on.
var taskActionErrors = []struct {
	err    error
	status int
	code   string
}{
	{ErrTaskNotFound, http.StatusNotFound, "task not found"},
	{ErrNoPlanToday, http.StatusConflict, "no_plan_today"},
	{ErrNotProposed, http.StatusConflict, "not_proposed"},
	{ErrAlreadyCommitted, http.StatusConflict, "already_committed"},
	{ErrNotInPool, http.StatusConflict, "not_in_pool"},
	{ErrNotYours, http.StatusConflict, "not_yours"},
	{ErrAlreadyDone, http.StatusConflict, "already_done"},
	{ErrTwoPersonTask, http.StatusConflict, "two_person_task"},
	{ErrRestricted, http.StatusConflict, "restricted"},
}

func (h *Handler) taskActionFailed(w http.ResponseWriter, err error) {
	for _, e := range taskActionErrors {
		if errors.Is(err, e.err) {
			httpx.WriteError(w, e.status, e.code)
			return
		}
	}
	httpx.InternalError(w, h.log, "chores", err)
}

type taskAction func(ctx context.Context, homeID, residentID, taskID string) error

// changeTask runs an action on the caller's own Resident and the Task of the
// path, then answers with the Day Plan as GET /home/day-plan does. A malformed
// id cannot name a Task, so it is the same 404 as an unknown one, before the
// database is asked.
func (h *Handler) changeTask(w http.ResponseWriter, r *http.Request, do taskAction) {
	id := r.PathValue("id")
	if !chores.ValidID(id) {
		httpx.WriteError(w, http.StatusNotFound, "task not found")
		return
	}
	m := identity.CurrentMembership(r.Context())
	if err := do(r.Context(), m.Home.ID, m.ResidentID, id); err != nil {
		h.taskActionFailed(w, err)
		return
	}
	h.Get(w, r)
}

// Accept answers POST /home/tasks/{id}/accept.
func (h *Handler) Accept(w http.ResponseWriter, r *http.Request) {
	h.changeTask(w, r, func(ctx context.Context, homeID, residentID, taskID string) error {
		return h.planner.Accept(ctx, homeID, residentID, taskID, h.clock.Now())
	})
}

// Refuse answers POST /home/tasks/{id}/refuse.
func (h *Handler) Refuse(w http.ResponseWriter, r *http.Request) {
	h.changeTask(w, r, func(ctx context.Context, homeID, residentID, taskID string) error {
		return h.planner.Refuse(ctx, homeID, residentID, taskID, h.clock.Now())
	})
}

// Take answers POST /home/tasks/{id}/take.
func (h *Handler) Take(w http.ResponseWriter, r *http.Request) {
	h.changeTask(w, r, func(ctx context.Context, homeID, residentID, taskID string) error {
		return h.planner.Take(ctx, homeID, residentID, taskID, h.clock.Now())
	})
}

// Complete answers POST /home/tasks/{id}/complete.
func (h *Handler) Complete(w http.ResponseWriter, r *http.Request) {
	h.changeTask(w, r, func(ctx context.Context, homeID, residentID, taskID string) error {
		return h.planner.Complete(ctx, homeID, residentID, taskID, h.clock.Now())
	})
}

// AcceptAll answers POST /home/day-plan/accept-all.
func (h *Handler) AcceptAll(w http.ResponseWriter, r *http.Request) {
	m := identity.CurrentMembership(r.Context())
	if err := h.planner.AcceptAll(r.Context(), m.Home.ID, m.ResidentID, h.clock.Now()); err != nil {
		h.taskActionFailed(w, err)
		return
	}
	h.Get(w, r)
}

type recordBody struct {
	On          string   `json:"on"`
	ResidentIDs []string `json:"residentIds"`
}

// recordErrors maps Planner.Record's errors: 404 for a Chore not in the Home,
// 400 for bad input and 409 for a state conflict.
var recordErrors = []struct {
	err    error
	status int
	code   string
}{
	{ErrChoreNotFound, http.StatusNotFound, "chore not found"},
	{ErrInFuture, http.StatusBadRequest, "in_future"},
	{ErrTooOld, http.StatusBadRequest, "too_old"},
	{ErrWrongResidentCount, http.StatusBadRequest, "wrong_resident_count"},
	{ErrNotAResident, http.StatusBadRequest, "not_a_resident"},
	{ErrAlreadyRecorded, http.StatusConflict, "already_recorded"},
	{ErrBeforeLastCompletion, http.StatusConflict, "before_last_completion"},
	{ErrAlreadyDone, http.StatusConflict, "already_done"},
}

// Record answers POST /home/chores/{id}/completions, open to any Resident of
// the Home (ADR 0035). Body: {"on": "YYYY-MM-DD", "residentIds": [...]}, the
// Home-local day from today back to 29 days ago and at least as many distinct
// current Residents as the Chore takes. It needs no Day Plan, and no
// Restriction, Drained or Responsible check.
//
// 201 {"completionId": "..."}. 404 "chore not found" for a malformed, unknown
// or other-Home id. 400: invalid_on, in_future, too_old, wrong_resident_count
// (none, too few or repeated), not_a_resident (malformed id or not in the
// Home). 409: already_recorded (a Completion of the Chore on that day),
// before_last_completion (earlier than its latest), already_done (a one-off
// Chore that is done).
func (h *Handler) Record(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if !chores.ValidID(id) {
		httpx.WriteError(w, http.StatusNotFound, "chore not found")
		return
	}
	var body recordBody
	if !httpx.DecodeBody(w, r, &body, 1<<10, true) {
		return
	}
	day, err := time.Parse(time.DateOnly, body.On)
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_on")
		return
	}
	seen := map[string]bool{}
	for _, rid := range body.ResidentIDs {
		if !chores.ValidID(rid) {
			httpx.WriteError(w, http.StatusBadRequest, "not_a_resident")
			return
		}
		seen[rid] = true
	}
	if len(body.ResidentIDs) == 0 || len(seen) != len(body.ResidentIDs) {
		httpx.WriteError(w, http.StatusBadRequest, "wrong_resident_count")
		return
	}
	m := identity.CurrentMembership(r.Context())
	completionID, err := h.planner.Record(r.Context(), m.Home.ID, id, allocation.DateOf(day), body.ResidentIDs, h.clock.Now())
	for _, e := range recordErrors {
		if errors.Is(err, e.err) {
			httpx.WriteError(w, e.status, e.code)
			return
		}
	}
	if err != nil {
		httpx.InternalError(w, h.log, "record completion", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]string{"completionId": completionID})
}
