package dayplan

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/allocation"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/tasks"
)

// ReasonAddedAfterPlan is the pool reason of an open Task the day's run did not
// see, for example a Chore created after the Allocation time.
const ReasonAddedAfterPlan = "added_after_plan"

// TaskView is an open Task with the reason it was assigned or left in the pool.
// The reason is empty before the day is planned.
type TaskView struct {
	tasks.Open
	Reason string `json:"reason,omitempty"`
	// With are the ids of the other Residents the Task is also given to: the
	// partner of a two-person Task. Absent for a one-person Task and in the
	// pool. A two-person Task is listed under each of its Residents.
	With []string `json:"with,omitempty"`
	// LastDone is the Chore's latest Completion, or null when it was never
	// done. It is the Chore's, not the Task's: the Task changes every round.
	LastDone *LastDone `json:"lastDone"`
}

// LastDone is the Chore's latest Completion: its Home-local date and the
// Residents on it, sorted. ResidentIDs is empty, never null, when all of them
// have left the Home.
type LastDone struct {
	Date        string   `json:"date"`
	ResidentIDs []string `json:"residentIds"`
}

// lastDoneByChore reads the latest Completion of each Chore of the open Tasks.
// The latest is by completed_on, then completed_at, so two Completions on one
// local day read as the later one.
func (s *Store) lastDoneByChore(ctx context.Context, open []tasks.Open) (map[string]*LastDone, error) {
	out := map[string]*LastDone{}
	if len(open) == 0 {
		return out, nil
	}
	choreIDs := make([]string, len(open))
	for i, o := range open {
		choreIDs[i] = o.ChoreID
	}
	rows, err := s.db.Query(ctx, `
		SELECT DISTINCT ON (t.chore_id) t.chore_id::text, k.completed_on,
		       COALESCE(array_agg(cr.resident_id::text ORDER BY cr.resident_id) FILTER (WHERE cr.resident_id IS NOT NULL), '{}')
		FROM completions k
		JOIN tasks t ON t.id = k.task_id
		LEFT JOIN completion_residents cr ON cr.completion_id = k.id
		WHERE t.chore_id = ANY($1::uuid[])
		GROUP BY t.chore_id, k.id
		ORDER BY t.chore_id, k.completed_on DESC, k.completed_at DESC, k.id DESC`, choreIDs)
	if err != nil {
		return nil, fmt.Errorf("day plan: last done: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var (
			chore string
			on    time.Time
			ld    LastDone
		)
		if err := rows.Scan(&chore, &on, &ld.ResidentIDs); err != nil {
			return nil, fmt.Errorf("day plan: last done: %w", err)
		}
		ld.Date = on.Format(time.DateOnly)
		out[chore] = &ld
	}
	return out, rows.Err()
}

// ResidentTasks are the Tasks one Resident was given, and what they already
// did today.
type ResidentTasks struct {
	ResidentID string     `json:"residentId"`
	Tasks      []TaskView `json:"tasks"`
	// Done are the Completions of this Resident dated the Home's date, oldest
	// first. Never null. A Resident who finished everything they were given
	// is still listed, with empty Tasks.
	Done []OtherDone `json:"done"`
}

// OtherDone is a Completion of another Resident. It has no completion id: only
// the Resident on a Completion can move it.
type OtherDone struct {
	ID          string    `json:"id"`
	ChoreName   string    `json:"choreName"`
	Category    string    `json:"category"`
	CompletedAt time.Time `json:"completedAt"`
	// With is the ids of the other Residents on the Completion, sorted, so a
	// two-person Completion names the partner under each holder. Never null.
	With []string `json:"with"`
}

// View is a Home's Day Plan for a local date, seen by one Resident.
type View struct {
	Date string `json:"date"`
	// Planned: today's run exists and produced a plan. Rejected: it exists but
	// the checker refused the proposal, so nothing is assigned today.
	Planned  bool `json:"planned"`
	Rejected bool `json:"rejected"`
	// RunID is today's run; a replan replaces it, even with the same plan.
	// Absent before the day is planned.
	RunID string `json:"runId,omitempty"`
	// Allocator names who made the plan; empty before the day is planned.
	Allocator string `json:"allocator"`
	// Energy is the caller's Energy the plan was made with: 0 when they have no
	// Baseline for the weekday or are away. Null before the plan, and when the
	// run did not plan them (they joined after it, or another Resident's "right
	// away" started it).
	Energy *int `json:"energy"`
	// Refused says the caller refused a Task of today's plan: "rescue" when it
	// was their rescue-day Task, else "task". Absent when they refused none.
	Refused string `json:"refused,omitempty"`
	// Mine are the caller's Tasks; Others lists the other Residents with Tasks
	// or with Completions today.
	Mine   []TaskView      `json:"mine"`
	Others []ResidentTasks `json:"others"`
	// Pool is every open Task that is not assigned today.
	Pool []TaskView `json:"pool"`
	// DoneToday are the Tasks the caller completed on the Home's date, oldest
	// first. Never null.
	DoneToday []DoneView `json:"doneToday"`
	// Explanation is the caller's own, set whenever the day is planned and Energy
	// is not null: the stored LLM text while it still matches their plan,
	// otherwise the template. Null before the plan and for a rejected run.
	Explanation *Explanation `json:"explanation"`
}

// DoneView is a Task the caller completed today.
type DoneView struct {
	ID string `json:"id"`
	// CompletionID names the Completion, for PATCH /home/completions/{id}.
	CompletionID string    `json:"completionId"`
	ChoreID      string    `json:"choreId"`
	ChoreName    string    `json:"choreName"`
	Category     string    `json:"category"`
	Effort       int       `json:"currentEffort"`
	CompletedAt  time.Time `json:"completedAt"`
	// With is the ids of the other Residents on the Completion, sorted. Never
	// null: a one-person Task is [].
	With []string `json:"with"`
}

// Store reads the stored Day Plan.
type Store struct {
	db    *pgxpool.Pool
	tasks *tasks.Store
}

// NewStore returns a Store over db.
func NewStore(db *pgxpool.Pool) *Store { return &Store{db: db, tasks: tasks.NewStore(db)} }

// given is one assignment of a Task: the Resident it went to and why.
type given struct{ resident, reason string }

// partnersOf are the other Residents holding the Task, sorted, so a two-person
// Task shows under each holder and names its partner.
func partnersOf(holders []given, self string) []string {
	var with []string
	for _, h := range holders {
		if h.resident != self {
			with = append(with, h.resident)
		}
	}
	slices.Sort(with)
	return with
}

// Today returns the Home's Day Plan for its local date at now, seen by the
// Resident. It only reads: it never plans and never refreshes the Tasks, so a
// plan cannot appear before the Allocation time. Yesterday's assignments are
// not today's, since runs are keyed by date, so a Task left undone is in
// today's pool until today's run assigns it.
func (s *Store) Today(ctx context.Context, homeID, timezone, residentID string, now time.Time) (View, error) {
	loc, err := time.LoadLocation(timezone)
	if err != nil {
		return View{}, fmt.Errorf("day plan: timezone %q: %w", timezone, err)
	}
	date := allocation.DateOf(now.In(loc)).Time()
	v := View{Date: date.Format(time.DateOnly), Mine: []TaskView{}, Others: []ResidentTasks{}, Pool: []TaskView{}}

	open, err := s.tasks.ListOpen(ctx, homeID)
	if err != nil {
		return View{}, err
	}
	lastDone, err := s.lastDoneByChore(ctx, open)
	if err != nil {
		return View{}, err
	}
	if v.DoneToday, err = s.doneToday(ctx, residentID, date); err != nil {
		return View{}, err
	}

	run, found, err := readRun(ctx, s.db, homeID, date)
	if err != nil {
		return View{}, err
	}
	if !found {
		for _, o := range open {
			v.Pool = append(v.Pool, TaskView{Open: o, LastDone: lastDone[o.ChoreID]})
		}
		return v, nil
	}
	v.RunID, v.Allocator = run.id, run.allocator
	v.Planned, v.Rejected = run.outcome == string(Planned), run.outcome == string(Rejected)

	rs := run.reasons
	energy, known := rs.Energy[residentID]
	if !known {
		// A run keeps no Energy for an Away Resident, whose day is still a rest
		// day (0). Anyone else without it was not planned.
		if known, err = awayOn(ctx, s.db, residentID, date); err != nil {
			return View{}, err
		}
	}
	if known {
		v.Energy = &energy
	}
	if rescue, refused := rs.Refused[residentID]; refused {
		v.Refused = "task"
		if rescue {
			v.Refused = "rescue"
		}
	}
	poolReason := map[string]string{}
	for _, p := range rs.Pool {
		poolReason[p.TaskID] = p.Reason
	}

	// A two-person Task has one assignment per Resident.
	by := map[string][]given{}
	for _, a := range run.assigned {
		by[a.task] = append(by[a.task], a.given)
	}

	at := map[string]int{} // index in v.Others by Resident id, in first-seen order
	for _, o := range open {
		holders := by[o.ID]
		if len(holders) == 0 {
			// A rejected run stored no pool, so its Tasks have no reason.
			reason, known := poolReason[o.ID]
			if !known && v.Planned {
				reason = ReasonAddedAfterPlan
			}
			v.Pool = append(v.Pool, TaskView{Open: o, Reason: reason, LastDone: lastDone[o.ChoreID]})
			continue
		}
		for _, g := range holders {
			tv := TaskView{Open: o, LastDone: lastDone[o.ChoreID], Reason: g.reason, With: partnersOf(holders, g.resident)}
			if g.resident == residentID {
				v.Mine = append(v.Mine, tv)
				continue
			}
			i, seen := at[g.resident]
			if !seen {
				i = len(v.Others)
				at[g.resident] = i
				v.Others = append(v.Others, ResidentTasks{ResidentID: g.resident, Tasks: []TaskView{}, Done: []OtherDone{}})
			}
			v.Others[i].Tasks = append(v.Others[i].Tasks, tv)
		}
	}
	if err := s.addOthersDone(ctx, &v, homeID, residentID, date); err != nil {
		return View{}, err
	}
	if v.Planned && v.Energy != nil {
		if v.Explanation, err = s.explanationFor(ctx, run, residentID, open); err != nil {
			return View{}, err
		}
	}
	return v, nil
}

// awayOn reports whether the Resident is in an away period on the date.
func awayOn(ctx context.Context, q querier, residentID string, date time.Time) (bool, error) {
	var away bool
	err := q.QueryRow(ctx, `
		SELECT EXISTS (SELECT 1 FROM user_away_periods p JOIN residents r ON r.user_id = p.user_id
		WHERE r.id = $1 AND $2 BETWEEN p.starts_on AND p.ends_on)`, residentID, date).Scan(&away)
	if err != nil {
		return false, fmt.Errorf("day plan: load away: %w", err)
	}
	return away, nil
}

// reader is the query half of *pgxpool.Pool.
type reader interface {
	querier
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
}

// assignment is one stored assignment with the facts about its Task.
type assignment struct {
	task string
	given
	category, importance string
	effort, people       int
}

// dayRun is a Home's stored run for a date: who made it, what came of it, the
// reasons it recorded and the assignments.
type dayRun struct {
	id, allocator, outcome string
	reasons                reasons
	assigned               []assignment
}

// readRun reads the Home's run for the date, or reports that there is none.
func readRun(ctx context.Context, q reader, homeID string, date time.Time) (dayRun, bool, error) {
	var (
		run dayRun
		raw []byte
	)
	err := q.QueryRow(ctx, `
		SELECT id, allocator, outcome, reasons FROM allocation_runs WHERE home_id = $1 AND plan_date = $2`,
		homeID, date).Scan(&run.id, &run.allocator, &run.outcome, &raw)
	if errors.Is(err, pgx.ErrNoRows) {
		return dayRun{}, false, nil
	}
	if err != nil {
		return dayRun{}, false, fmt.Errorf("day plan: load run: %w", err)
	}
	if err := json.Unmarshal(raw, &run.reasons); err != nil {
		return dayRun{}, false, fmt.Errorf("day plan: read reasons: %w", err)
	}
	rows, err := q.Query(ctx, `
		SELECT x.task_id, x.resident_id, x.reason, c.category, c.importance, t.current_effort, c.people
		FROM day_plan_assignments x
		JOIN tasks t ON t.id = x.task_id
		JOIN chores c ON c.id = t.chore_id
		WHERE x.run_id = $1
		ORDER BY x.task_id, x.resident_id`, run.id)
	if err != nil {
		return dayRun{}, false, fmt.Errorf("day plan: load assignments: %w", err)
	}
	run.assigned, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (x assignment, err error) {
		var effort, people int16
		if err := r.Scan(&x.task, &x.resident, &x.reason, &x.category, &x.importance, &effort, &people); err != nil {
			return x, err
		}
		x.effort, x.people = int(effort), int(people)
		return x, nil
	})
	if err != nil {
		return dayRun{}, false, fmt.Errorf("day plan: load assignments: %w", err)
	}
	return run, true, nil
}

// doneToday is the Tasks the Resident completed on the date, oldest first.
func (s *Store) doneToday(ctx context.Context, residentID string, date time.Time) ([]DoneView, error) {
	rows, err := s.db.Query(ctx, `
		SELECT t.id, k.id, c.id, c.name, c.category, t.current_effort, k.completed_at,
				COALESCE((SELECT array_agg(o.resident_id::text ORDER BY o.resident_id::text)
					FROM completion_residents o
					WHERE o.completion_id = k.id AND o.resident_id <> $1), '{}')
		FROM completions k
		JOIN completion_residents cr ON cr.completion_id = k.id
		JOIN tasks t ON t.id = k.task_id
		JOIN chores c ON c.id = t.chore_id
		WHERE cr.resident_id = $1 AND k.completed_on = $2
		ORDER BY k.completed_at, t.id`, residentID, date)
	if err != nil {
		return nil, fmt.Errorf("day plan: load completions: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (d DoneView, err error) {
		var effort int16
		if err := r.Scan(&d.ID, &d.CompletionID, &d.ChoreID, &d.ChoreName, &d.Category, &effort, &d.CompletedAt, &d.With); err != nil {
			return d, err
		}
		if d.With == nil {
			d.With = []string{}
		}
		d.Effort = int(effort)
		return d, nil
	})
	if err != nil {
		return nil, fmt.Errorf("day plan: load completions: %w", err)
	}
	if out == nil {
		out = []DoneView{}
	}
	return out, nil
}

// addOthersDone fills Others[].Done in one query over the Home's other
// Residents. A Resident with Completions but no Task left is appended after the
// others, in the order of their first Completion.
func (s *Store) addOthersDone(ctx context.Context, v *View, homeID, residentID string, date time.Time) error {
	rows, err := s.db.Query(ctx, `
		SELECT cr.resident_id::text, t.id, c.name, c.category, k.completed_at,
				COALESCE((SELECT array_agg(o.resident_id::text ORDER BY o.resident_id::text)
					FROM completion_residents o
					WHERE o.completion_id = k.id AND o.resident_id <> cr.resident_id), '{}')
		FROM completions k
		JOIN completion_residents cr ON cr.completion_id = k.id
		JOIN residents r ON r.id = cr.resident_id
		JOIN tasks t ON t.id = k.task_id
		JOIN chores c ON c.id = t.chore_id
		WHERE r.home_id = $1 AND cr.resident_id <> $2 AND k.completed_on = $3
		ORDER BY k.completed_at, t.id, cr.resident_id`, homeID, residentID, date)
	if err != nil {
		return fmt.Errorf("day plan: load others' completions: %w", err)
	}
	type row struct {
		resident string
		OtherDone
	}
	list, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (x row, err error) {
		return x, r.Scan(&x.resident, &x.ID, &x.ChoreName, &x.Category, &x.CompletedAt, &x.With)
	})
	if err != nil {
		return fmt.Errorf("day plan: load others' completions: %w", err)
	}
	at := map[string]int{}
	for i, o := range v.Others {
		at[o.ResidentID] = i
	}
	for _, x := range list {
		i, seen := at[x.resident]
		if !seen {
			i = len(v.Others)
			at[x.resident] = i
			v.Others = append(v.Others, ResidentTasks{ResidentID: x.resident, Tasks: []TaskView{}, Done: []OtherDone{}})
		}
		v.Others[i].Done = append(v.Others[i].Done, x.OtherDone)
	}
	return nil
}
