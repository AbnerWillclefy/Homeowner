package dayplan

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/allocation"
)

// The errors of CorrectCompletion (ADR 0018, ADR 0031).
var (
	// ErrCompletionNotFound: no such Completion in the Home.
	ErrCompletionNotFound = errors.New("completion not found")
	// ErrInFuture: the new time is after now.
	ErrInFuture = errors.New("completion time is in the future")
	// ErrTooOld: the Completion, or its new Home-local date, is before today-29.
	ErrTooOld = errors.New("completion time is too old")
	// ErrBeforeTask: the new Home-local date is before the Task's window start.
	ErrBeforeTask = errors.New("completion time is before the task")
	// ErrWrongResidentCount: the Residents are not as many as the Chore takes, or repeat.
	ErrWrongResidentCount = errors.New("wrong number of residents")
	// ErrNotAResident: a named Resident is not a current Resident of the Home.
	ErrNotAResident = errors.New("not a resident of the home")
)

// maxBackDays is how far back a Completion may be re-dated, and how old it may be to be corrected.
const maxBackDays = 29

// CorrectCompletion corrects a Completion for any Resident of the Home (ADR
// 0031): a non-nil at sets the Completion's time and Home-local date and the
// Task's closing date to that date, so a recurring Chore restarts from the real
// day (ADR 0001, ADR 0018); non-nil residentIDs replace the Residents named on
// it, with no Restriction or Responsible check, since it records what happened.
// Everything is one transaction under the Home lock, which also keeps a Resident
// from leaving between the check and the insert, and it serialises with Complete
// and the Allocation.
func (p *Planner) CorrectCompletion(ctx context.Context, homeID, completionID string, at *time.Time, residentIDs []string, now time.Time) error {
	return p.inHomeTx(ctx, homeID, now, "correct completion", func(tx pgx.Tx, clock homeClock) error {
		var (
			taskID      string
			windowStart time.Time
			completedOn time.Time
			people      int
		)
		err := tx.QueryRow(ctx, `
			SELECT k.task_id, t.window_start, k.completed_on, c.people
			FROM completions k
			JOIN tasks t ON t.id = k.task_id
			JOIN chores c ON c.id = t.chore_id
			WHERE k.id = $1 AND c.home_id = $2
			FOR UPDATE OF k, t`, completionID, homeID).Scan(&taskID, &windowStart, &completedOn, &people)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrCompletionNotFound
		}
		if err != nil {
			return fmt.Errorf("correct completion: %w", err)
		}
		if allocation.DateOf(completedOn) < clock.date-maxBackDays {
			return ErrTooOld
		}
		if at != nil {
			date := allocation.DateOf(at.In(clock.loc))
			switch {
			case at.After(now):
				return ErrInFuture
			case date < clock.date-maxBackDays:
				return ErrTooOld
			case date.Time().Before(windowStart):
				return ErrBeforeTask
			}
			if _, err := tx.Exec(ctx, `UPDATE completions SET completed_at = $2, completed_on = $3 WHERE id = $1`,
				completionID, *at, date.Time()); err != nil {
				return fmt.Errorf("correct completion: %w", err)
			}
			if _, err := tx.Exec(ctx, `UPDATE tasks SET closed_on = $2 WHERE id = $1`, taskID, date.Time()); err != nil {
				return fmt.Errorf("correct completion: %w", err)
			}
		}
		if residentIDs == nil {
			return nil
		}
		if len(residentIDs) != people {
			return ErrWrongResidentCount
		}
		var known int
		if err := tx.QueryRow(ctx, `SELECT count(*) FROM residents WHERE home_id = $1 AND id = ANY($2::uuid[])`,
			homeID, residentIDs).Scan(&known); err != nil {
			return fmt.Errorf("correct completion: %w", err)
		}
		if known != len(residentIDs) {
			return ErrNotAResident
		}
		if _, err := tx.Exec(ctx, `DELETE FROM completion_residents WHERE completion_id = $1`, completionID); err != nil {
			return fmt.Errorf("correct completion: %w", err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO completion_residents (completion_id, resident_id) SELECT $1, unnest($2::uuid[])`,
			completionID, residentIDs); err != nil {
			return fmt.Errorf("correct completion: %w", err)
		}
		return nil
	})
}
