// Package tasks keeps a Home's Tasks up to date and lists the open pool (see
// GLOSSARY.md). The rule for when Tasks open and grow lives in the pure
// schedule package; this package reads, applies it and writes in one
// transaction.
package tasks

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/allocation"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/schedule"
)

// statementTimeout keeps a refresh well inside the Lambda limit.
const statementTimeout = "5s"

// Open is a Task in the open pool, with the Chore fields Residents need to
// see it.
type Open struct {
	ID            string `json:"id"`
	ChoreID       string `json:"choreId"`
	ChoreName     string `json:"choreName"`
	Category      string `json:"category"`
	WindowStart   string `json:"windowStart"`
	WindowEnd     string `json:"windowEnd"`
	CurrentEffort int    `json:"currentEffort"`
	BaseEffort    int    `json:"baseEffort"`
	People        int    `json:"people"`
	Importance    string `json:"importance"`
	// SuggestTwoPerson: the Chore builds up, repeats and takes one person,
	// and this Task has reached the Effort cap (schedule.MaxEffort), so the
	// app suggests making the Chore two-person. Derived on every read and never
	// stored: it goes once the Chore is two-person or the Task is done.
	SuggestTwoPerson bool `json:"suggestTwoPerson"`
	// ResponsibleResidentID is the Chore's responsible Resident, nil for Nobody.
	ResponsibleResidentID *string `json:"responsibleResidentId"`
}

// Store reads and writes the tasks table.
type Store struct {
	db *pgxpool.Pool
}

// NewStore returns a Store over db.
func NewStore(db *pgxpool.Pool) *Store { return &Store{db: db} }

// choreRow is a Chore with its latest Task, as the schedule rule needs them.
type choreRow struct {
	id     string
	chore  schedule.Chore
	latest *schedule.Task
	taskID string
}

// Refresh brings the Home's Tasks up to date for the local date at now: it
// opens Tasks that are due and updates the current Effort of open ones. It is
// idempotent, since the result is derived from dates, and safe to run
// concurrently: each Chore row is locked while it is decided, and the partial
// unique index on open Tasks is the final guard. It runs in a transaction of
// its own, for callers outside a Day Plan run (GET /home/tasks); the Day Plan
// calls RefreshIn inside its own transaction instead.
func (s *Store) Refresh(ctx context.Context, homeID string, now time.Time) error {
	tx, err := s.db.Begin(ctx)
	if err != nil {
		return fmt.Errorf("refresh tasks: %w", err)
	}
	defer tx.Rollback(ctx) //nolint:errcheck // a no-op after Commit

	today, loc, err := homeToday(ctx, tx, homeID, now)
	if err != nil {
		return err
	}
	if err := RefreshIn(ctx, tx, homeID, today, loc, now); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("refresh tasks: %w", err)
	}
	return nil
}

// RefreshIn is Refresh inside the caller's transaction, for the date and zone
// the caller already worked out, so a Day Plan run uses one date throughout.
// The Chore rows stay locked until the caller's transaction ends.
//
// The statement timeout covers only the Chore work. SET LOCAL lasts until the
// transaction ends, so the caller's value is put back afterwards, whether it
// came from the session or from the caller's own SET LOCAL.
func RefreshIn(ctx context.Context, tx pgx.Tx, homeID string, today allocation.Date, loc *time.Location, now time.Time) error {
	var previous string
	if err := tx.QueryRow(ctx, `SELECT current_setting('statement_timeout')`).Scan(&previous); err != nil {
		return fmt.Errorf("refresh tasks: %w", err)
	}
	if _, err := tx.Exec(ctx, "SET LOCAL statement_timeout = '"+statementTimeout+"'"); err != nil {
		return fmt.Errorf("refresh tasks: %w", err)
	}
	rows, err := loadChores(ctx, tx, homeID, loc)
	if err != nil {
		return err
	}
	for _, r := range rows {
		if err := apply(ctx, tx, r, schedule.Decide(r.chore, r.latest, today), now); err != nil {
			return err
		}
	}
	if _, err := tx.Exec(ctx, `SELECT set_config('statement_timeout', $1, true)`, previous); err != nil {
		return fmt.Errorf("refresh tasks: %w", err)
	}
	return nil
}

// homeToday returns the local date at now in the Home's zone, and the zone.
func homeToday(ctx context.Context, tx pgx.Tx, homeID string, now time.Time) (allocation.Date, *time.Location, error) {
	var zone string
	if err := tx.QueryRow(ctx, `SELECT timezone FROM homes WHERE id = $1`, homeID).Scan(&zone); err != nil {
		return 0, nil, fmt.Errorf("refresh tasks: load home: %w", err)
	}
	// Never fall back to UTC silently: a wrong day would open the wrong Tasks.
	loc, err := time.LoadLocation(zone)
	if err != nil {
		return 0, nil, fmt.Errorf("refresh tasks: home timezone %q: %w", zone, err)
	}
	return allocation.DateOf(now.In(loc)), loc, nil
}

// loadChores reads the Home's Chores, each with its latest Task, locking the
// Chore rows so concurrent refreshes are serialised per Chore.
func loadChores(ctx context.Context, tx pgx.Tx, homeID string, loc *time.Location) ([]choreRow, error) {
	rows, err := tx.Query(ctx, `
		SELECT c.id, c.base_effort, c.interval_days, c.allowed_weekdays, c.builds_up, c.created_at,
		       t.id, t.status, t.window_start, t.window_end, t.current_effort, t.closed_on
		FROM chores c
		LEFT JOIN LATERAL (
			SELECT * FROM tasks WHERE chore_id = c.id ORDER BY window_start DESC, created_at DESC LIMIT 1
		) t ON true
		WHERE c.home_id = $1
		ORDER BY c.created_at, c.id
		FOR UPDATE OF c`, homeID)
	if err != nil {
		return nil, fmt.Errorf("refresh tasks: load chores: %w", err)
	}
	defer rows.Close()

	var all []choreRow
	for rows.Next() {
		var (
			r        choreRow
			interval *int32
			weekdays []int16
			created  time.Time
			tID      *string
			status   *string
			ws, we   *time.Time
			effort   *int16
			closedOn *time.Time
			base     int16
		)
		if err := rows.Scan(&r.id, &base, &interval, &weekdays, &r.chore.BuildsUp, &created,
			&tID, &status, &ws, &we, &effort, &closedOn); err != nil {
			return nil, fmt.Errorf("refresh tasks: scan: %w", err)
		}
		r.chore = choreFromRow(base, interval, weekdays, r.chore.BuildsUp, created, loc)
		r.latest = latestTask(tID, status, ws, we, effort, closedOn)
		if tID != nil {
			r.taskID = *tID
		}
		all = append(all, r)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("refresh tasks: load chores: %w", err)
	}
	return all, nil
}

// choreFromRow maps a chores row to the schedule's Chore, with Created as a
// date in the Home's zone.
func choreFromRow(base int16, interval *int32, weekdays []int16, buildsUp bool, created time.Time, loc *time.Location) schedule.Chore {
	c := schedule.Chore{
		BaseEffort: int(base),
		BuildsUp:   buildsUp,
		Created:    allocation.DateOf(created.In(loc)),
	}
	c.IntervalDays = intervalDays(interval)
	for _, w := range weekdays {
		c.AllowedWeekdays = append(c.AllowedWeekdays, int(w))
	}
	return c
}

// intervalDays maps the nullable interval_days column; nil is a one-off Chore.
func intervalDays(interval *int32) *int {
	if interval == nil {
		return nil
	}
	n := int(*interval)
	return &n
}

// latestTask maps the joined tasks columns to the Chore's latest Task. It is
// nil when the Chore has none (tID is nil); ClosedOn is set only when the
// column is non-NULL.
func latestTask(tID, status *string, ws, we *time.Time, effort *int16, closedOn *time.Time) *schedule.Task {
	if tID == nil {
		return nil
	}
	t := &schedule.Task{
		Done:          *status == "done",
		WindowStart:   allocation.DateOf(*ws),
		WindowEnd:     allocation.DateOf(*we),
		CurrentEffort: int(*effort),
	}
	if closedOn != nil {
		t.ClosedOn = allocation.DateOf(*closedOn)
	}
	return t
}

// apply writes the schedule's decision for one Chore.
func apply(ctx context.Context, tx pgx.Tx, r choreRow, dec schedule.Decision, now time.Time) error {
	var err error
	switch dec.Action {
	case schedule.Open:
		// A conflict means an open Task already exists; the index decides.
		_, err = tx.Exec(ctx, `
			INSERT INTO tasks (chore_id, status, window_start, window_end, current_effort, created_at)
			VALUES ($1, 'open', $2, $3, $4, $5)
			ON CONFLICT DO NOTHING`,
			r.id, dec.WindowStart.Time(), dec.WindowEnd.Time(), dec.Effort, now)
	case schedule.SetEffort:
		_, err = tx.Exec(ctx, `UPDATE tasks SET current_effort = $2 WHERE id = $1`, r.taskID, dec.Effort)
	}
	if err != nil {
		return fmt.Errorf("refresh tasks: write: %w", err)
	}
	return nil
}

// ListOpen returns the Home's open Tasks, oldest window first. Never nil.
func (s *Store) ListOpen(ctx context.Context, homeID string) ([]Open, error) {
	rows, err := s.db.Query(ctx, `
		SELECT t.id, c.id, c.name, c.category, t.window_start, t.window_end, t.current_effort, c.base_effort, c.people, c.importance,
		       c.builds_up, c.interval_days, c.responsible_resident_id
		FROM tasks t JOIN chores c ON c.id = t.chore_id
		WHERE c.home_id = $1 AND t.status = 'open'
		ORDER BY t.window_start, c.created_at, t.id`, homeID)
	if err != nil {
		return nil, fmt.Errorf("list open tasks: %w", err)
	}
	defer rows.Close()
	out := []Open{}
	for rows.Next() {
		var (
			o        Open
			ws, we   time.Time
			buildsUp bool
			interval *int32
		)
		if err := rows.Scan(&o.ID, &o.ChoreID, &o.ChoreName, &o.Category, &ws, &we,
			&o.CurrentEffort, &o.BaseEffort, &o.People, &o.Importance, &buildsUp, &interval, &o.ResponsibleResidentID); err != nil {
			return nil, fmt.Errorf("list open tasks: %w", err)
		}
		o.SuggestTwoPerson = schedule.SuggestsTwoPerson(
			schedule.Chore{BuildsUp: buildsUp, IntervalDays: intervalDays(interval)}, o.People, o.CurrentEffort)
		o.WindowStart, o.WindowEnd = ws.Format(time.DateOnly), we.Format(time.DateOnly)
		out = append(out, o)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("list open tasks: %w", err)
	}
	return out, nil
}
