package dayplan

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"slices"

	"github.com/jackc/pgx/v5"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/allocation"
)

type replanned struct{ assigned, pooled int }

// replan plans one Resident again inside the day's planned run, or does
// nothing (nil) when there is no run or it was rejected.
func (p *Planner) replan(ctx context.Context, tx pgx.Tx, homeID, residentID string, date allocation.Date) (*replanned, error) {
	run, found, err := loadRun(ctx, tx, homeID, date)
	if err != nil || !found || run.outcome != Planned {
		return nil, err
	}
	return p.replanRun(ctx, tx, homeID, residentID, date, run)
}

// storedRun is a run row as the re-plan needs it.
type storedRun struct {
	id      string
	outcome Outcome
	reasons reasons
}

// loadRun reads the Home's run for the date; found is false when there is none.
func loadRun(ctx context.Context, tx pgx.Tx, homeID string, date allocation.Date) (run storedRun, found bool, err error) {
	var (
		outcome string
		raw     []byte
	)
	err = tx.QueryRow(ctx, `SELECT id, outcome, reasons FROM allocation_runs WHERE home_id = $1 AND plan_date = $2`,
		homeID, date.Time()).Scan(&run.id, &outcome, &raw)
	if errors.Is(err, pgx.ErrNoRows) {
		return storedRun{}, false, nil
	}
	if err != nil {
		return storedRun{}, false, fmt.Errorf("replan: load run: %w", err)
	}
	run.outcome = Outcome(outcome)
	if err := json.Unmarshal(raw, &run.reasons); err != nil {
		return storedRun{}, false, fmt.Errorf("replan: read reasons: %w", err)
	}
	return run, true, nil
}

// replanRun plans one Resident again inside a planned run, by two rules: it
// replaces only the Resident's Proposed rows (not the ones they completed), and it never proposes a refused
// Task again. The Proposed rows are their one-person rows whose reason is not
// taken. The rows it keeps (taken, two-person, and the rescue day, which is
// decided by the Home's plan) cost their Effort off the Energy it may hand out,
// never below 0. It loads the whole Home's State, not only the Resident, so
// Energy and Restrictions come from the one code path PlanHome uses. A Check-in
// and "get my tasks right away" share it.
func (p *Planner) replanRun(ctx context.Context, tx pgx.Tx, homeID, residentID string, date allocation.Date, run storedRun) (*replanned, error) {
	rs := run.reasons
	runID := run.id
	st, err := loadState(ctx, tx, homeID, date)
	if err != nil {
		return nil, err
	}
	given, err := givenToOthers(ctx, tx, runID, residentID)
	if err != nil {
		return nil, err
	}
	for _, e := range rs.refusedTasks() {
		given[e.TaskID] = true
	}
	kept, rescueDay, err := keptRows(ctx, tx, runID, residentID)
	if err != nil {
		return nil, err
	}
	left := st.energy[residentID]
	for id, effort := range kept {
		left -= effort
		given[id] = true
	}
	left = max(left, 0)
	if rescueDay {
		left = 0 // a rescue day is the Task alone
	}
	// A rescue Task is decided by the Home's plan: a one-Resident re-plan would
	// ignore the other Residents' rescue days.
	rescueQueue := map[string]bool{}
	for _, t := range st.state.Tasks {
		if allocation.InRescueQueue(t, st.state.Today) {
			given[t.ID], rescueQueue[t.ID] = true, true
		}
	}
	sub, ok := subState(st.state, residentID, given)
	if !ok {
		return nil, fmt.Errorf("check in: resident %s is not in the home", residentID)
	}
	sub.Residents[0].WeekEnergy[st.state.Today.Weekday()] = left

	res, err := p.alloc.Plan(sub)
	if err != nil {
		return nil, fmt.Errorf("check in: allocator %s failed: %w", p.alloc.Name(), err)
	}
	if vs := allocation.Check(res.DayPlan, sub); len(vs) > 0 {
		return nil, fmt.Errorf("check in: allocator %s proposal refused by the checker: %d violations, first: %s",
			p.alloc.Name(), len(vs), vs[0].Detail)
	}

	oldPool := rs.Pool
	rs.replan(residentID, st.energy[residentID], res)
	// The re-plan did not see rescue-queue Tasks: the pooled ones keep their
	// morning reason, and the ones this Resident already holds stay assigned.
	for _, e := range oldPool {
		if rescueQueue[e.TaskID] && !slices.ContainsFunc(rs.Pool, func(p pooled) bool { return p.TaskID == e.TaskID }) {
			rs.Pool = append(rs.Pool, e)
		}
	}
	if err := persist(ctx, tx, runID, residentID, date, res, rs, kept); err != nil {
		return nil, err
	}
	return &replanned{assigned: len(res.DayPlan.Assignments), pooled: len(res.Pool)}, nil
}

// keptRows is the Tasks of the Resident's rows a re-plan leaves as they are:
// the ones they took, every two-person row, the rescue day and the ones they
// completed, each with its Effort. rescueDay says the Resident holds one.
func keptRows(ctx context.Context, tx pgx.Tx, runID, residentID string) (kept map[string]int, rescueDay bool, err error) {
	rows, err := tx.Query(ctx, `
		SELECT d.task_id, d.reason, t.current_effort
		FROM day_plan_assignments d
		JOIN tasks t ON t.id = d.task_id
		JOIN chores c ON c.id = t.chore_id
		WHERE d.run_id = $1 AND d.resident_id = $2 AND (d.reason IN ($3, $4) OR c.people > 1 OR t.status = 'done')`,
		runID, residentID, ReasonTaken, string(allocation.ReasonRescueDay))
	if err != nil {
		return nil, false, fmt.Errorf("check in: load kept rows: %w", err)
	}
	kept = map[string]int{}
	for rows.Next() {
		var (
			id, reason string
			effort     int
		)
		if err := rows.Scan(&id, &reason, &effort); err != nil {
			return nil, false, fmt.Errorf("check in: load kept rows: %w", err)
		}
		kept[id], rescueDay = effort, rescueDay || reason == string(allocation.ReasonRescueDay)
	}
	return kept, rescueDay, rows.Err()
}

// subState narrows st to one Resident and to the Tasks not given to someone
// else today. ok is false when the Resident is not in st.
func subState(st allocation.State, residentID string, given map[string]bool) (sub allocation.State, ok bool) {
	sub = allocation.State{Today: st.Today, CategoryDone: st.CategoryDone}
	for _, r := range st.Residents {
		if r.ID == residentID {
			sub.Residents, ok = []allocation.Resident{r}, true
		}
	}
	for _, t := range st.Tasks {
		if !given[t.ID] {
			sub.Tasks = append(sub.Tasks, t)
		}
	}
	return sub, ok
}

// persist replaces the Resident's rows in the run, but the kept ones, and
// writes its reasons.
func persist(ctx context.Context, tx pgx.Tx, runID, residentID string, date allocation.Date, res allocation.Result, rs reasons, keep map[string]int) error {
	// Never nil: pgx sends a nil slice as NULL, and NOT (x = ANY(NULL)) is NULL,
	// so nothing would be cleared when keep is empty.
	kept := append([]string{}, slices.Sorted(maps.Keys(keep))...)
	if _, err := tx.Exec(ctx, `
		DELETE FROM day_plan_assignments
		WHERE run_id = $1 AND resident_id = $2 AND NOT (task_id = ANY($3::uuid[]))`,
		runID, residentID, kept); err != nil {
		return fmt.Errorf("check in: clear assignments: %w", err)
	}
	// An old build's Commitment on a dropped Task would read as an undone promise (a Streak break).
	if _, err := tx.Exec(ctx, `
		DELETE FROM task_residents tr
		WHERE tr.resident_id = $1 AND tr.committed_on = $2 AND NOT (tr.task_id = ANY($3::uuid[]))
		  AND NOT EXISTS (SELECT 1 FROM completions k WHERE k.task_id = tr.task_id)`,
		residentID, date.Time(), kept); err != nil {
		return fmt.Errorf("check in: clear commitments: %w", err)
	}
	if err := insertAssignments(ctx, tx, runID, res.DayPlan.Assignments); err != nil {
		return fmt.Errorf("check in: store assignment: %w", err)
	}
	return writeReasons(ctx, tx, runID, rs)
}

// givenToOthers is the set of Task ids the run gave to Residents other than
// residentID.
func givenToOthers(ctx context.Context, tx pgx.Tx, runID, residentID string) (map[string]bool, error) {
	rows, err := tx.Query(ctx, `SELECT task_id FROM day_plan_assignments WHERE run_id = $1 AND resident_id <> $2`, runID, residentID)
	if err != nil {
		return nil, fmt.Errorf("check in: load assignments: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return nil, fmt.Errorf("check in: load assignments: %w", err)
	}
	out := make(map[string]bool, len(ids))
	for _, id := range ids {
		out[id] = true
	}
	return out, nil
}
