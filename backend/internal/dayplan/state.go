package dayplan

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/allocation"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/chores"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/profile"
)

// loaded is the State plus what the run record keeps about it.
type loaded struct {
	state allocation.State
	// energy is each Resident's Energy for the day, by Resident id.
	energy map[string]int
	// away are the Residents away today. They are not in state (they get no Day
	// Plan), but they may still take from the pool, so the referee needs them.
	away []allocation.Resident
}

// loadState reads the Home's open Tasks (overdue ones too: nothing is tied to a
// day until it is assigned), its Residents with their Energy for each weekday
// (learned from the last 4 weeks of Completions, never from a Check-in), their
// lasting Restrictions, their effective Preferences (non-neutral only), the
// Date of their last Completion of each Chore and the Home's Completions per
// Category. A Resident away today (profile.OpenAway) is left out of the State
// and kept in loaded.away; the others carry the days of their away period within
// the next week, which the rescue day skips.
func loadState(ctx context.Context, q pgx.Tx, homeID string, today allocation.Date) (loaded, error) {
	out := loaded{state: allocation.State{Today: today}, energy: map[string]int{}}

	var err error
	if out.state.Tasks, err = loadTasks(ctx, q, homeID); err != nil {
		return loaded{}, err
	}
	residents, err := loadResidents(ctx, q, homeID)
	if err != nil {
		return loaded{}, err
	}
	userIDs := make([]string, len(residents))
	for i, r := range residents {
		userIDs[i] = r.userID
	}
	profiles, err := profile.LoadMany(ctx, q, userIDs)
	if err != nil {
		return loaded{}, err
	}
	away, err := profile.OpenAway(ctx, q, userIDs, today)
	if err != nil {
		return loaded{}, err
	}
	choreRestrictions, err := loadChoreRestrictions(ctx, q, homeID)
	if err != nil {
		return loaded{}, err
	}
	done, joined, err := loadHistory(ctx, q, homeID, today)
	if err != nil {
		return loaded{}, err
	}
	if out.state.CategoryDone, err = loadCategoryDone(ctx, q, homeID, today); err != nil {
		return loaded{}, err
	}

	homeChores, err := chores.ListIn(ctx, q, homeID)
	if err != nil {
		return loaded{}, err
	}
	specific, err := loadSpecificPreferences(ctx, q, homeID)
	if err != nil {
		return loaded{}, err
	}
	lastDone, err := loadLastDone(ctx, q, homeID, today)
	if err != nil {
		return loaded{}, err
	}

	for _, r := range residents {
		p := profiles[r.userID]
		var baseline [7]*int
		for w, points := range p.Baseline {
			baseline[w] = &points
		}
		res := allocation.Resident{ID: r.id, ChoreRestrictions: choreRestrictions[r.id],
			Preferences: preferencesOf(p, homeChores, specific[r.id]), LastDone: lastDone[r.id]}
		for _, d := range p.Restrictions {
			res.DemandRestrictions = append(res.DemandRestrictions, allocation.Demand(d))
		}
		res.WeekEnergy = allocation.LearnEnergy(baseline, done[r.id], joined[r.id], today)
		// A Resident with Energy is never left with a day too small for any Task.
		w := today.Weekday()
		if baseline[w] != nil {
			res.WeekEnergy[w] = max(res.WeekEnergy[w], min(allocation.Floor(res, out.state), *baseline[w]))
		}
		if period, ok := away[r.userID]; ok {
			if period.Covers(today) {
				out.away = append(out.away, res)
				continue
			}
			for d := today + 1; d < today+7; d++ {
				if period.Covers(d) {
					res.Away = append(res.Away, d)
				}
			}
		}
		out.state.Residents = append(out.state.Residents, res)
		out.energy[r.id] = res.EnergyOn(today)
	}
	return out, nil
}

func loadTasks(ctx context.Context, q pgx.Tx, homeID string) ([]allocation.Task, error) {
	rows, err := q.Query(ctx, `
		SELECT t.id, c.id, t.current_effort, c.category, c.importance, c.people, c.demands, c.allowed_weekdays,
		       t.window_start, t.window_end, c.responsible_resident_id
		FROM tasks t JOIN chores c ON c.id = t.chore_id
		WHERE c.home_id = $1 AND t.status = 'open'
		ORDER BY t.window_start, c.created_at, t.id`, homeID)
	if err != nil {
		return nil, fmt.Errorf("load open tasks: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (t allocation.Task, err error) {
		var (
			effort, people       int16
			category, importance string
			demands              []string
			weekdays             []int16
			ws, we               time.Time
			responsible          *string
		)
		if err := r.Scan(&t.ID, &t.ChoreID, &effort, &category, &importance, &people, &demands, &weekdays, &ws, &we, &responsible); err != nil {
			return t, err
		}
		t.Effort, t.People, t.Importance = int(effort), int(people), allocation.Importance(importance)
		t.Category = allocation.Category(category)
		t.WindowStart, t.WindowEnd = allocation.DateOf(ws), allocation.DateOf(we)
		if responsible != nil {
			t.Responsible = *responsible
		}
		for _, d := range demands {
			t.Demands = append(t.Demands, allocation.Demand(d))
		}
		for _, w := range weekdays {
			t.AllowedWeekdays = append(t.AllowedWeekdays, int(w))
		}
		return t, nil
	})
	if err != nil {
		return nil, fmt.Errorf("load open tasks: %w", err)
	}
	return out, nil
}

// loadHistory reads the Effort each Resident completed on each local date of
// the 4 weeks before today (today excluded), and the local date each joined. A
// two-person Completion lists both Residents, so each gets its full Effort. A
// done Task keeps the Effort it had when it was done (the Refresh rewrites only
// open Tasks), so current_effort is the Effort at completion.
func loadHistory(ctx context.Context, q pgx.Tx, homeID string, today allocation.Date) (done map[string][]allocation.DayEffort, joined map[string]allocation.Date, err error) {
	rows, err := q.Query(ctx, `
		SELECT cr.resident_id, k.completed_on, sum(t.current_effort)
		FROM completions k
		JOIN completion_residents cr ON cr.completion_id = k.id
		JOIN tasks t ON t.id = k.task_id
		WHERE k.home_id = $1 AND k.completed_on >= $2 AND k.completed_on < $3
		GROUP BY cr.resident_id, k.completed_on`, homeID, (today - 28).Time(), today.Time())
	if err != nil {
		return nil, nil, fmt.Errorf("load history: %w", err)
	}
	done = map[string][]allocation.DayEffort{}
	for rows.Next() {
		var (
			id     string
			on     time.Time
			effort int64
		)
		if err := rows.Scan(&id, &on, &effort); err != nil {
			return nil, nil, fmt.Errorf("load history: %w", err)
		}
		done[id] = append(done[id], allocation.DayEffort{Date: allocation.DateOf(on), Effort: int(effort)})
	}
	if err := rows.Err(); err != nil {
		return nil, nil, fmt.Errorf("load history: %w", err)
	}
	rows, err = q.Query(ctx, `
		SELECT r.id, (r.created_at AT TIME ZONE h.timezone)::date
		FROM residents r JOIN homes h ON h.id = r.home_id WHERE r.home_id = $1`, homeID)
	if err != nil {
		return nil, nil, fmt.Errorf("load history: %w", err)
	}
	joined = map[string]allocation.Date{}
	for rows.Next() {
		var (
			id string
			on time.Time
		)
		if err := rows.Scan(&id, &on); err != nil {
			return nil, nil, fmt.Errorf("load history: %w", err)
		}
		joined[id] = allocation.DateOf(on)
	}
	return done, joined, rows.Err()
}

// loadCategoryDone counts the Home's Completions per Chore category over the 4
// weeks before today.
func loadCategoryDone(ctx context.Context, q pgx.Tx, homeID string, today allocation.Date) (map[allocation.Category]int, error) {
	rows, err := q.Query(ctx, `
		SELECT c.category, count(*)
		FROM completions k JOIN tasks t ON t.id = k.task_id JOIN chores c ON c.id = t.chore_id
		WHERE k.home_id = $1 AND k.completed_on >= $2 AND k.completed_on < $3
		GROUP BY c.category`, homeID, (today - 28).Time(), today.Time())
	if err != nil {
		return nil, fmt.Errorf("load category history: %w", err)
	}
	out := map[allocation.Category]int{}
	for rows.Next() {
		var (
			cat string
			n   int64
		)
		if err := rows.Scan(&cat, &n); err != nil {
			return nil, fmt.Errorf("load category history: %w", err)
		}
		out[allocation.Category(cat)] = int(n)
	}
	return out, rows.Err()
}

type residentRow struct{ id, userID string }

func loadResidents(ctx context.Context, q pgx.Tx, homeID string) ([]residentRow, error) {
	rows, err := q.Query(ctx, `SELECT id, user_id FROM residents WHERE home_id = $1 ORDER BY created_at, id`, homeID)
	if err != nil {
		return nil, fmt.Errorf("load residents: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (x residentRow, err error) {
		return x, r.Scan(&x.id, &x.userID)
	})
	if err != nil {
		return nil, fmt.Errorf("load residents: %w", err)
	}
	return out, nil
}

// loadChoreRestrictions returns the Chore ids each Resident is restricted
// from, by Resident id.
func loadChoreRestrictions(ctx context.Context, q pgx.Tx, homeID string) (map[string][]string, error) {
	rows, err := q.Query(ctx, `
		SELECT q.resident_id, q.chore_id
		FROM resident_chore_restrictions q JOIN residents r ON r.id = q.resident_id
		WHERE r.home_id = $1`, homeID)
	if err != nil {
		return nil, fmt.Errorf("load chore restrictions: %w", err)
	}
	type restriction struct{ resident, chore string }
	rs, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (x restriction, err error) {
		return x, r.Scan(&x.resident, &x.chore)
	})
	if err != nil {
		return nil, fmt.Errorf("load chore restrictions: %w", err)
	}
	out := map[string][]string{}
	for _, x := range rs {
		out[x.resident] = append(out[x.resident], x.chore)
	}
	return out, nil
}

// reasons is the jsonb stored on the run: what cannot be recomputed later
// because Energy and Restrictions change. All values are stable ids.
type reasons struct {
	Pool   []pooled       `json:"pool"`
	Energy map[string]int `json:"energy"`
	// Refused is who refused a Task in this run, by Resident id: true when it was their rescue-day Task.
	Refused    map[string]bool `json:"refused,omitempty"`
	Violations []violation     `json:"violations,omitempty"`
	Error      string          `json:"error,omitempty"`
}

// add appends the pool of a proposal. It is the one place that turns an
// allocation.Result into the stored shape. The assignments are not kept here:
// day_plan_assignments is their only record.
func (rs *reasons) add(res allocation.Result) {
	for _, e := range res.Pool {
		rs.Pool = append(rs.Pool, pooled{TaskID: e.TaskID, Reason: string(e.Reason)})
	}
}

// replan swaps one Resident's part of a planned run for the result of planning
// them again: their Energy and the pool (the assignments are rows). A Task that
// was already in the pool and still is keeps its reason, since it is about
// everyone; a Task newly released into the pool gets the new plan's reason.
func (rs *reasons) replan(residentID string, energy int, res allocation.Result) {
	refused := rs.refusedTasks()
	oldPool := make(map[string]string, len(rs.Pool))
	for _, e := range rs.Pool {
		oldPool[e.TaskID] = e.Reason
	}
	if rs.Energy == nil {
		rs.Energy = map[string]int{}
	}
	rs.Energy[residentID] = energy
	rs.Pool = []pooled{}
	rs.add(res)
	for i, e := range rs.Pool {
		if old, was := oldPool[e.TaskID]; was {
			rs.Pool[i].Reason = old
		}
	}
	// A refused Task is not a candidate of the new plan, so it is absent from
	// the new pool; without this it would drop out of the reasons and the view
	// would call it added_after_plan.
	for _, e := range refused {
		if !slices.ContainsFunc(rs.Pool, func(p pooled) bool { return p.TaskID == e.TaskID }) {
			rs.Pool = append(rs.Pool, e)
		}
	}
}

// refusedTasks are the pool entries of Tasks a Resident refused.
func (rs *reasons) refusedTasks() []pooled {
	var out []pooled
	for _, e := range rs.Pool {
		if e.Reason == ReasonRefused {
			out = append(out, e)
		}
	}
	return out
}

// refuse takes the Task out of the assignments and puts it in the pool with
// the refused reason. It is the one place a refusal is written.
func (rs *reasons) refuse(taskID string) {
	rs.release(taskID)
	rs.Pool = append(rs.Pool, pooled{TaskID: taskID, Reason: ReasonRefused})
}

// take takes the Task out of the pool; the assignment itself is a row in
// day_plan_assignments.
func (rs *reasons) take(taskID string) {
	rs.release(taskID)
}

// release drops the Task's entry in the pool.
func (rs *reasons) release(taskID string) {
	rs.Pool = slices.DeleteFunc(rs.Pool, func(p pooled) bool { return p.TaskID == taskID })
}

// writeReasons stores the run's reasons.
func writeReasons(ctx context.Context, tx pgx.Tx, runID string, rs reasons) error {
	body, err := json.Marshal(rs)
	if err != nil {
		return fmt.Errorf("write reasons: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE allocation_runs SET reasons = $2 WHERE id = $1`, runID, body); err != nil {
		return fmt.Errorf("write reasons: %w", err)
	}
	return nil
}

type pooled struct {
	TaskID string `json:"taskId"`
	Reason string `json:"reason"`
}

type violation struct {
	Kind       string `json:"kind"`
	TaskID     string `json:"taskId,omitempty"`
	ResidentID string `json:"residentId,omitempty"`
	Level      string `json:"level,omitempty"`
	Detail     string `json:"detail"`
}

// lockHome locks the Home row, which serialises planners without blocking the
// foreign key checks of rows that point at the Home (FOR NO KEY UPDATE), and
// returns the Home's local clock at now. Only inHomeTx calls it.
func lockHome(ctx context.Context, tx pgx.Tx, homeID string, now time.Time) (homeClock, error) {
	var zone string
	if err := tx.QueryRow(ctx, `SELECT timezone FROM homes WHERE id = $1 FOR NO KEY UPDATE`, homeID).Scan(&zone); err != nil {
		return homeClock{}, fmt.Errorf("lock home: %w", err)
	}
	return clockIn(zone, now)
}

// insertRun writes one allocation_runs row and returns its id.
// fallback_reason stays NULL: no run falls back from a model any more.
func insertRun(ctx context.Context, tx pgx.Tx, homeID string, date allocation.Date, now time.Time, allocator string, outcome Outcome, rs reasons) (string, error) {
	body, err := json.Marshal(rs)
	if err != nil {
		return "", fmt.Errorf("store run: %w", err)
	}
	var runID string
	err = tx.QueryRow(ctx, `
		INSERT INTO allocation_runs (home_id, plan_date, allocator, outcome, reasons, created_at)
		VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
		homeID, date.Time(), allocator, string(outcome), body, now).Scan(&runID)
	if err != nil {
		return "", fmt.Errorf("store run: %w", err)
	}
	return runID, nil
}

// store writes the run and its assignments.
func store(ctx context.Context, tx pgx.Tx, homeID string, date allocation.Date, now time.Time, rec runRecord) (runID string, err error) {
	runID, err = insertRun(ctx, tx, homeID, date, now, rec.allocator, rec.outcome, rec.reasons)
	if err != nil {
		return "", err
	}
	if err := insertAssignments(ctx, tx, runID, rec.result.DayPlan.Assignments); err != nil {
		return "", fmt.Errorf("store assignment: %w", err)
	}
	return runID, nil
}

// insertAssignments is the one writer of day_plan_assignments rows: the plan,
// a re-plan and Take all go through it. Callers wrap the error with their own
// context.
func insertAssignments(ctx context.Context, tx pgx.Tx, runID string, as []allocation.Assignment) error {
	for _, a := range as {
		if _, err := tx.Exec(ctx, `
			INSERT INTO day_plan_assignments (run_id, task_id, resident_id, reason) VALUES ($1, $2, $3, $4)`,
			runID, a.TaskID, a.ResidentID, string(a.Reason)); err != nil {
			return err
		}
	}
	return nil
}
