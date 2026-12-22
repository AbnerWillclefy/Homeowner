package insight

import (
	"context"
	"errors"
	"fmt"
	"maps"
	"slices"
	"sort"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/allocation"
)

// due is a Resident owed an insight for the week starting week.
type due struct {
	residentID, homeID, userID string
	week                       allocation.Date
}

// store is the insight's database edge.
type store struct{ db *pgxpool.Pool }

// dueResidents are the Residents of the Homes, in order of Home, joining and id,
// who have no weekly_insights row for the Home's week. A row with null texts (a
// failed attempt) counts: nothing retries it.
func (s store) dueResidents(ctx context.Context, homes []Home) ([]due, error) {
	ids := make([]string, len(homes))
	weeks := make([]time.Time, len(homes))
	for i, h := range homes {
		start, _ := WeekOf(h.Date)
		ids[i], weeks[i] = h.ID, start.Time()
	}
	rows, err := s.db.Query(ctx, `
		SELECT r.id::text, r.home_id::text, r.user_id::text, h.week_start
		FROM unnest($1::uuid[], $2::date[]) AS h(home_id, week_start)
		JOIN residents r ON r.home_id = h.home_id
		WHERE NOT EXISTS (SELECT 1 FROM weekly_insights w WHERE w.resident_id = r.id AND w.week_start = h.week_start)
		ORDER BY r.home_id, r.created_at, r.id`, ids, weeks)
	if err != nil {
		return nil, fmt.Errorf("insight: list due residents: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (d due, err error) {
		var w time.Time
		if err := r.Scan(&d.residentID, &d.homeID, &d.userID, &w); err != nil {
			return d, err
		}
		d.week = allocation.DateOf(w)
		return d, nil
	})
	if err != nil {
		return nil, fmt.Errorf("insight: list due residents: %w", err)
	}
	return out, nil
}

// claim inserts the Resident's row for the week, which is what makes the call
// happen at most once: with no row returned another tick has it. The row has no
// text yet; a failed attempt leaves it so.
func (s store) claim(ctx context.Context, d due, now time.Time) (bool, error) {
	var id string
	err := s.db.QueryRow(ctx, `
		INSERT INTO weekly_insights (resident_id, home_id, week_start, created_at)
		VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING RETURNING resident_id::text`,
		d.residentID, d.homeID, d.week.Time(), now).Scan(&id)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return false, nil
	case err != nil:
		return false, fmt.Errorf("insight: claim: %w", err)
	}
	return true, nil
}

// write keeps the answer on the claimed row. The call was paid for, so it runs
// under a context of its own, whatever happened to the budget.
func (s store) write(ctx context.Context, d due, a Answer) error {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
	defer cancel()
	if _, err := s.db.Exec(ctx, `
		UPDATE weekly_insights
		SET summary_en = $3, summary_pt = $4, recommendation_en = $5, recommendation_pt = $6
		WHERE resident_id = $1 AND week_start = $2`,
		d.residentID, d.week.Time(), a.Summary.EnUS, a.Summary.PtBR, a.Recommendation.EnUS, a.Recommendation.PtBR); err != nil {
		return fmt.Errorf("insight: store: %w", err)
	}
	return nil
}

// facts reads the Facts of the Resident's week.
func (s store) facts(ctx context.Context, d due) (Facts, error) {
	start, end := d.week, d.week+6 // the Monday and the Sunday
	f := Facts{
		Week:       Week{Start: dateText(start), End: dateText(end)},
		Reader:     Reader{Energy: []DayEnergy{}, Restrictions: Restrictions{Demands: []string{}, Chores: []string{}}},
		Housemates: []Housemate{},
		Chores:     []Chore{},
	}
	if err := s.people(ctx, d, start, end, &f); err != nil {
		return f, err
	}
	if err := s.restrictions(ctx, d, &f); err != nil {
		return f, err
	}
	if err := s.energyAndAssignments(ctx, d, start, end, &f); err != nil {
		return f, err
	}
	return f, s.chores(ctx, d, start, end, &f)
}

func dateText(d allocation.Date) string { return d.Time().Format("2006-01-02") }

// people reads the Home's Residents with the Completions they are named on in
// the week: the reader's own go to Reader, the rest to Housemates.
func (s store) people(ctx context.Context, d due, start, end allocation.Date, f *Facts) error {
	rows, err := s.db.Query(ctx, `
		SELECT r.id::text, u.display_name, coalesce(c.done, 0), coalesce(c.effort, 0)
		FROM residents r
		JOIN users u ON u.id = r.user_id
		LEFT JOIN (
			SELECT cr.resident_id, count(*) AS done, sum(t.current_effort) AS effort
			FROM completions k
			JOIN completion_residents cr ON cr.completion_id = k.id
			JOIN tasks t ON t.id = k.task_id
			WHERE k.home_id = $1 AND k.completed_on BETWEEN $2 AND $3
			GROUP BY cr.resident_id
		) c ON c.resident_id = r.id
		WHERE r.home_id = $1
		ORDER BY r.created_at, r.id`, d.homeID, start.Time(), end.Time())
	if err != nil {
		return fmt.Errorf("insight: read residents: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var (
			id         string
			name       *string
			done, work int
		)
		if err := rows.Scan(&id, &name, &done, &work); err != nil {
			return fmt.Errorf("insight: read residents: %w", err)
		}
		if id == d.residentID {
			f.Reader.Name, f.Reader.Done, f.Reader.EffortDone = name, done, work
		} else {
			f.Housemates = append(f.Housemates, Housemate{Name: name, Done: done, EffortDone: work})
		}
	}
	return rows.Err()
}

// restrictions reads the reader's own lasting Restrictions.
func (s store) restrictions(ctx context.Context, d due, f *Facts) error {
	var err error
	if f.Reader.Restrictions.Demands, err = s.strings(ctx, `
		SELECT ur.demand FROM user_demand_restrictions ur JOIN residents r ON r.user_id = ur.user_id
		WHERE r.id = $1 ORDER BY ur.demand`, d.residentID); err != nil {
		return err
	}
	f.Reader.Restrictions.Chores, err = s.strings(ctx, `
		SELECT c.name FROM resident_chore_restrictions rc JOIN chores c ON c.id = rc.chore_id
		WHERE rc.resident_id = $1 ORDER BY c.name`, d.residentID)
	return err
}

func (s store) strings(ctx context.Context, query string, args ...any) ([]string, error) {
	rows, err := s.db.Query(ctx, query, args...)
	if err != nil {
		return nil, fmt.Errorf("insight: read restrictions: %w", err)
	}
	out, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return nil, fmt.Errorf("insight: read restrictions: %w", err)
	}
	if out == nil {
		out = []string{}
	}
	return out, nil
}

// energyAndAssignments reads the Energy the reader's plan used on each day of
// the week (null for a day with no run) and how many Tasks the plans kept for
// them and how many they took from the pool.
func (s store) energyAndAssignments(ctx context.Context, d due, start, end allocation.Date, f *Facts) error {
	rows, err := s.db.Query(ctx, `
		SELECT plan_date, (reasons -> 'energy' ->> $2)::int FROM allocation_runs
		WHERE home_id = $1 AND plan_date BETWEEN $3 AND $4`, d.homeID, d.residentID, start.Time(), end.Time())
	if err != nil {
		return fmt.Errorf("insight: read energy: %w", err)
	}
	energy := map[allocation.Date]*int{}
	for rows.Next() {
		var (
			day time.Time
			e   *int
		)
		if err := rows.Scan(&day, &e); err != nil {
			rows.Close()
			return fmt.Errorf("insight: read energy: %w", err)
		}
		energy[allocation.DateOf(day)] = e
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("insight: read energy: %w", err)
	}
	for day := start; day <= end; day++ {
		f.Reader.Energy = append(f.Reader.Energy, DayEnergy{Date: dateText(day), Energy: energy[day]})
	}
	err = s.db.QueryRow(ctx, `
		SELECT count(DISTINCT a.task_id) FILTER (WHERE a.reason <> 'taken'),
		       count(DISTINCT a.task_id) FILTER (WHERE a.reason = 'taken')
		FROM day_plan_assignments a JOIN allocation_runs r ON r.id = a.run_id
		WHERE a.resident_id = $1 AND r.plan_date BETWEEN $2 AND $3`,
		d.residentID, start.Time(), end.Time()).Scan(&f.Reader.Proposed, &f.Reader.Taken)
	if err != nil {
		return fmt.Errorf("insight: read assignments: %w", err)
	}
	return nil
}

// chores reads what happened to each Chore of the Home in the week: who did it,
// how often it was pooled or refused, and how overdue it ended the week.
func (s store) chores(ctx context.Context, d due, start, end allocation.Date, f *Facts) error {
	byID := map[string]*Chore{}
	get := func(id, title, category string) *Chore {
		c, ok := byID[id]
		if !ok {
			c = &Chore{Title: title, Category: category, PooledReasons: []string{}}
			byID[id] = c
		}
		return c
	}
	// Done, by the reader and by others.
	rows, err := s.db.Query(ctx, `
		SELECT c.id::text, c.name, c.category,
		       count(*) FILTER (WHERE cr.resident_id = $2), count(*) FILTER (WHERE cr.resident_id <> $2)
		FROM completions k
		JOIN completion_residents cr ON cr.completion_id = k.id
		JOIN tasks t ON t.id = k.task_id
		JOIN chores c ON c.id = t.chore_id
		WHERE k.home_id = $1 AND k.completed_on BETWEEN $3 AND $4
		GROUP BY c.id, c.name, c.category`, d.homeID, d.residentID, start.Time(), end.Time())
	if err != nil {
		return fmt.Errorf("insight: read chores: %w", err)
	}
	if err := eachRow(rows, func(r pgx.Rows) error {
		var id, title, cat string
		var mine, others int
		if err := r.Scan(&id, &title, &cat, &mine, &others); err != nil {
			return err
		}
		c := get(id, title, cat)
		c.DoneByReader, c.DoneByOthers = mine, others
		return nil
	}); err != nil {
		return fmt.Errorf("insight: read chores: %w", err)
	}
	// Left in the pool or refused, by the runs of the week. A refusal is stored
	// as a pool entry with the reason "refused" and no Resident.
	rows, err = s.db.Query(ctx, `
		SELECT c.id::text, c.name, c.category, e ->> 'reason', count(DISTINCT t.id)
		FROM allocation_runs r
		CROSS JOIN LATERAL jsonb_array_elements(
			CASE WHEN jsonb_typeof(r.reasons -> 'pool') = 'array' THEN r.reasons -> 'pool' ELSE '[]'::jsonb END) e
		JOIN tasks t ON t.id::text = e ->> 'taskId'
		JOIN chores c ON c.id = t.chore_id
		WHERE r.home_id = $1 AND r.plan_date BETWEEN $2 AND $3
		GROUP BY c.id, c.name, c.category, e ->> 'reason'`, d.homeID, start.Time(), end.Time())
	if err != nil {
		return fmt.Errorf("insight: read chores: %w", err)
	}
	if err := eachRow(rows, func(r pgx.Rows) error {
		var id, title, cat, reason string
		var n int
		if err := r.Scan(&id, &title, &cat, &reason, &n); err != nil {
			return err
		}
		c := get(id, title, cat)
		if reason == "refused" {
			c.Refused = n
		} else {
			c.PooledReasons = append(c.PooledReasons, reason)
		}
		return nil
	}); err != nil {
		return fmt.Errorf("insight: read chores: %w", err)
	}
	// Open and past its window at the end of the week; a Task closed after Sunday was still open then.
	rows, err = s.db.Query(ctx, `
		SELECT c.id::text, c.name, c.category, max($2::date - t.window_end)
		FROM tasks t JOIN chores c ON c.id = t.chore_id
		WHERE c.home_id = $1 AND (t.status = 'open' OR t.closed_on > $2) AND t.window_end < $2
		GROUP BY c.id, c.name, c.category`, d.homeID, end.Time())
	if err != nil {
		return fmt.Errorf("insight: read chores: %w", err)
	}
	if err := eachRow(rows, func(r pgx.Rows) error {
		var id, title, cat string
		var days int
		if err := r.Scan(&id, &title, &cat, &days); err != nil {
			return err
		}
		get(id, title, cat).OverdueDays = days
		return nil
	}); err != nil {
		return fmt.Errorf("insight: read chores: %w", err)
	}
	// By title, then id, so the order does not depend on the map.
	for _, id := range slices.Sorted(maps.Keys(byID)) {
		slices.Sort(byID[id].PooledReasons)
		f.Chores = append(f.Chores, *byID[id])
	}
	sort.SliceStable(f.Chores, func(i, j int) bool { return f.Chores[i].Title < f.Chores[j].Title })
	return nil
}

// eachRow calls fn on every row and closes them, returning the first error.
func eachRow(rows pgx.Rows, fn func(pgx.Rows) error) error {
	defer rows.Close()
	for rows.Next() {
		if err := fn(rows); err != nil {
			return err
		}
	}
	return rows.Err()
}
