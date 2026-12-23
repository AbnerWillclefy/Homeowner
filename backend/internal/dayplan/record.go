package dayplan

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/allocation"
)

// The errors of Record, besides ErrInFuture, ErrTooOld, ErrWrongResidentCount
// and ErrNotAResident (ADR 0031, ADR 0035).
var (
	// ErrChoreNotFound: the Chore does not exist or is not in the Home.
	ErrChoreNotFound = errors.New("chore not found")
	// ErrAlreadyRecorded: the Chore already has a Completion on that day.
	ErrAlreadyRecorded = errors.New("chore is already completed on that day")
	// ErrBeforeLastCompletion: the day is earlier than the Chore's latest Completion.
	// Refused, because the next Task counts from the latest one.
	ErrBeforeLastCompletion = errors.New("day is before the chore's last completion")
)

// Record records a Completion of the Chore on the Home-local day on, by the
// named Residents, for any Resident of the Home: it records what really
// happened, so it needs no Day Plan, Restriction or Responsible check (ADR
// 0035). The Chore's open Task, if any, is closed on that day and its window
// start pulled back to it when later; with none, a done Task with window
// [on, on] is inserted, so the schedule counts the Chore's next window from
// the Completion (ADR 0001, ADR 0018). A one-off Chore with a done Task is
// ErrAlreadyDone. Residents may be more than the Chore takes, never fewer.
//
// One transaction under the Home lock, then the Chore row lock: the order of
// the Refresh that GET /home/tasks runs, so it cannot open a Task meanwhile.
// completed_at is now for today and noon Home-local for an earlier day.
func (p *Planner) Record(ctx context.Context, homeID, choreID string, on allocation.Date, residentIDs []string, now time.Time) (string, error) {
	var completionID string
	err := p.inHomeTx(ctx, homeID, now, "record completion", func(tx pgx.Tx, clock homeClock) error {
		switch {
		case on > clock.date:
			return ErrInFuture
		case on < clock.date-maxBackDays:
			return ErrTooOld
		}
		var (
			people   int
			interval *int32
		)
		err := tx.QueryRow(ctx, `SELECT people, interval_days FROM chores WHERE id = $1 AND home_id = $2 FOR UPDATE`,
			choreID, homeID).Scan(&people, &interval)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrChoreNotFound
		}
		if err != nil {
			return fmt.Errorf("record completion: %w", err)
		}
		if len(residentIDs) < people {
			return ErrWrongResidentCount
		}
		var known int
		if err := tx.QueryRow(ctx, `SELECT count(*) FROM residents WHERE home_id = $1 AND id = ANY($2::uuid[])`,
			homeID, residentIDs).Scan(&known); err != nil {
			return fmt.Errorf("record completion: %w", err)
		}
		if known != len(residentIDs) {
			return ErrNotAResident
		}
		var same bool
		var last *time.Time
		if err := tx.QueryRow(ctx, `
			SELECT coalesce(bool_or(k.completed_on = $2), false), max(k.completed_on)
			FROM completions k JOIN tasks t ON t.id = k.task_id WHERE t.chore_id = $1`,
			choreID, on.Time()).Scan(&same, &last); err != nil {
			return fmt.Errorf("record completion: %w", err)
		}
		if same {
			return ErrAlreadyRecorded
		}
		if last != nil && allocation.DateOf(*last) > on {
			return ErrBeforeLastCompletion
		}
		var taskID string
		err = tx.QueryRow(ctx, `
			UPDATE tasks SET status = 'done', closed_on = $2, window_start = LEAST(window_start, $2)
			WHERE chore_id = $1 AND status = 'open' RETURNING id`, choreID, on.Time()).Scan(&taskID)
		if errors.Is(err, pgx.ErrNoRows) {
			taskID, err = insertDoneTask(ctx, tx, choreID, interval == nil, on, now)
		}
		if err != nil {
			return err
		}
		at := now
		if on < clock.date {
			y, m, d := on.Time().Date()
			at = time.Date(y, m, d, 12, 0, 0, 0, clock.loc)
		}
		if err := tx.QueryRow(ctx, `
			INSERT INTO completions (task_id, completed_at, completed_on, home_id) VALUES ($1, $2, $3, $4) RETURNING id`,
			taskID, at, on.Time(), homeID).Scan(&completionID); err != nil {
			return fmt.Errorf("record completion: %w", err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO completion_residents (completion_id, resident_id) SELECT $1, unnest($2::uuid[])`,
			completionID, residentIDs); err != nil {
			return fmt.Errorf("record completion: %w", err)
		}
		return nil
	})
	return completionID, err
}

// insertDoneTask is the Task of a Completion the Chore had no open Task for. A
// one-off Chore that already has a done Task gets none (ErrAlreadyDone).
func insertDoneTask(ctx context.Context, tx pgx.Tx, choreID string, oneOff bool, on allocation.Date, now time.Time) (string, error) {
	if oneOff {
		var done bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM tasks WHERE chore_id = $1)`, choreID).Scan(&done); err != nil {
			return "", fmt.Errorf("record completion: %w", err)
		}
		if done {
			return "", ErrAlreadyDone
		}
	}
	var id string
	err := tx.QueryRow(ctx, `
		INSERT INTO tasks (chore_id, status, window_start, window_end, current_effort, created_at, closed_on)
		SELECT id, 'done', $2, $2, base_effort, $3, $2 FROM chores WHERE id = $1 RETURNING id`,
		choreID, on.Time(), now).Scan(&id)
	if err != nil {
		return "", fmt.Errorf("record completion: %w", err)
	}
	return id, nil
}
