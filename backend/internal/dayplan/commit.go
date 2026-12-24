package dayplan

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/allocation"
)

// The errors of the Day Plan actions. The server maps each to a status and a
// stable code; this package knows no HTTP.
var (
	// ErrTaskNotFound: the Task does not exist or is not in the Home.
	ErrTaskNotFound = errors.New("task not found")
	// ErrNoPlanToday: the Home has no run for its local date, or it was
	// rejected, so there is no Day Plan to act on.
	ErrNoPlanToday = errors.New("no day plan today")
	// ErrNotProposed: the Task is not Proposed to the caller today.
	ErrNotProposed = errors.New("task is not proposed to you")
	// ErrNotInPool: the Task is assigned to someone today.
	ErrNotInPool = errors.New("task is not in the pool")
	// ErrNotYours: the caller does not hold the Task today.
	ErrNotYours = errors.New("task is not yours")
	// ErrAlreadyDone: the Task was completed.
	ErrAlreadyDone = errors.New("task is already done")
	// ErrTwoPersonTask: a Task for two people is never taken from the pool:
	// only the Allocation hands it out, to both partners at once.
	ErrTwoPersonTask = errors.New("task needs two people")
	// ErrRestricted: the Resident may not do the Task today, because of a
	// Restriction or because its Chore is not allowed on this weekday.
	ErrRestricted = errors.New("task is restricted for you")
)

// ReasonRefused is the pool reason of a Task a Resident refused. A refused Task
// stays in the pool until the next Allocation: no re-plan hands it out again.
const ReasonRefused = "refused"

// ReasonTaken is the assignment reason of a Task a Resident took from the pool.
const ReasonTaken = "taken"

// acting is what an action sees once the Home is locked and today's planned
// run is loaded.
type acting struct {
	tx   pgx.Tx
	home string
	// date is the Home's local date; now the instant of the request.
	date allocation.Date
	now  time.Time
	// run is today's run; nil when the Home has none or it produced no plan.
	run *storedRun
}

// requirePlan is ErrNoPlanToday when there is no Day Plan to act on.
func (a *acting) requirePlan() error {
	if a.run == nil {
		return ErrNoPlanToday
	}
	return nil
}

// lockProposed locks the Task and checks it is still open and Proposed
// to the Resident today: the preamble of Refuse.
func (a *acting) lockProposed(ctx context.Context, residentID, taskID string) (taskState, error) {
	ts, err := lockTask(ctx, a.tx, a.home, taskID)
	if err != nil {
		return ts, err
	}
	if ts.done {
		return ts, ErrAlreadyDone
	}
	mine, err := holds(ctx, a.tx, a.run.id, taskID, residentID)
	if err != nil {
		return ts, err
	}
	if !mine {
		return ts, ErrNotProposed
	}
	return ts, nil
}

// act runs do in one transaction that locks the Home as the job and
// "right away" do, so actions and plans serialise. a.run is nil when there
// is no plan today, and do says what that means (most call requirePlan); any
// error rolls everything back.
func (p *Planner) act(ctx context.Context, homeID string, now time.Time, name string, do func(a *acting) error) error {
	// No Refresh: Refuse and Take never open Tasks.
	return p.inHomeTx(ctx, homeID, now, name, func(tx pgx.Tx, clock homeClock) error {
		date := clock.date
		run, found, err := loadRun(ctx, tx, homeID, date)
		if err != nil {
			return err
		}
		a := &acting{tx: tx, home: homeID, date: date, now: now}
		if found && run.outcome == Planned {
			a.run = &run
		}
		return do(a)
	})
}

// taskState is a Task of the Home, locked for the rest of the transaction.
type taskState struct {
	done   bool
	people int
}

// lockTask finds the Task in the Home and locks its row, so two actions on one
// Task serialise.
func lockTask(ctx context.Context, tx pgx.Tx, homeID, taskID string) (taskState, error) {
	var (
		ts     taskState
		status string
		people int16
	)
	err := tx.QueryRow(ctx, `
		SELECT t.status, c.people
		FROM tasks t JOIN chores c ON c.id = t.chore_id
		WHERE t.id = $1 AND c.home_id = $2
		FOR UPDATE OF t`, taskID, homeID).Scan(&status, &people)
	if errors.Is(err, pgx.ErrNoRows) {
		return taskState{}, ErrTaskNotFound
	}
	if err != nil {
		return taskState{}, fmt.Errorf("lock task: %w", err)
	}
	ts.done, ts.people = status == "done", int(people)
	return ts, nil
}

// holds reports whether the run gave the Task to the Resident.
func holds(ctx context.Context, tx pgx.Tx, runID, taskID, residentID string) (bool, error) {
	var ok bool
	err := tx.QueryRow(ctx, `
		SELECT EXISTS (SELECT 1 FROM day_plan_assignments WHERE run_id = $1 AND task_id = $2 AND resident_id = $3)`,
		runID, taskID, residentID).Scan(&ok)
	if err != nil {
		return false, fmt.Errorf("look for assignment: %w", err)
	}
	return ok, nil
}

// assignedToday reports whether the run gave the Task to anyone.
func assignedToday(ctx context.Context, tx pgx.Tx, runID, taskID string) (bool, error) {
	var ok bool
	err := tx.QueryRow(ctx, `
		SELECT EXISTS (SELECT 1 FROM day_plan_assignments WHERE run_id = $1 AND task_id = $2)`,
		runID, taskID).Scan(&ok)
	if err != nil {
		return false, fmt.Errorf("look for assignment: %w", err)
	}
	return ok, nil
}

// Refuse sends the Resident's Proposed Task back to the pool, with no penalty.
// No re-plan hands it out again until the next Allocation.
func (p *Planner) Refuse(ctx context.Context, homeID, residentID, taskID string, now time.Time) error {
	return p.act(ctx, homeID, now, "refuse", func(a *acting) error {
		if err := a.requirePlan(); err != nil {
			return err
		}
		if _, err := a.lockProposed(ctx, residentID, taskID); err != nil {
			return err
		}
		var reason string
		if err := a.tx.QueryRow(ctx, `SELECT reason FROM day_plan_assignments WHERE run_id = $1 AND task_id = $2 AND resident_id = $3`,
			a.run.id, taskID, residentID).Scan(&reason); err != nil {
			return fmt.Errorf("refuse: %w", err)
		}
		if a.run.reasons.Refused == nil {
			a.run.reasons.Refused = map[string]bool{}
		}
		a.run.reasons.Refused[residentID] = reason == string(allocation.ReasonRescueDay)
		// A two-person Task is refused while both partners hold it, and it frees both.
		if _, err := a.tx.Exec(ctx, `DELETE FROM day_plan_assignments WHERE run_id = $1 AND task_id = $2`, a.run.id, taskID); err != nil {
			return fmt.Errorf("refuse: %w", err)
		}
		a.run.reasons.refuse(taskID)
		return writeReasons(ctx, a.tx, a.run.id, a.run.reasons)
	})
}

// GoAway returns to the pool the open Tasks today's plan proposed to a Resident
// who is now away; what they took or finished stays. A no-op when they are not
// away today or there is no plan. The Tasks are not refused, so a Resident who
// ends the period today can be proposed them again.
func (p *Planner) GoAway(ctx context.Context, homeID, residentID string, now time.Time) error {
	return p.act(ctx, homeID, now, "go away", func(a *acting) error {
		if a.run == nil {
			return nil
		}
		away, err := awayOn(ctx, a.tx, residentID, a.date.Time())
		if err != nil || !away {
			return err
		}
		// One partner cannot do a two-person Task alone, so both rows go, as in Refuse.
		rows, err := a.tx.Query(ctx, `
			DELETE FROM day_plan_assignments d USING tasks t JOIN chores c ON c.id = t.chore_id
			WHERE d.run_id = $1 AND t.id = d.task_id AND t.status <> 'done' AND d.task_id IN (
				SELECT task_id FROM day_plan_assignments WHERE run_id = $1 AND resident_id = $2 AND reason <> $3)
			RETURNING d.task_id, c.people, c.responsible_resident_id IS NOT DISTINCT FROM $2`,
			a.run.id, residentID, ReasonTaken)
		if err != nil {
			return fmt.Errorf("go away: %w", err)
		}
		var (
			taskID      string
			people      int
			responsible bool
		)
		if _, err := pgx.ForEachRow(rows, []any{&taskID, &people, &responsible}, func() error {
			// No reason by default: housemates must not learn that the Resident is away.
			back := pooled{TaskID: taskID}
			switch {
			case people > 1:
				back.Reason = string(allocation.ReasonTwoPersonDeferred)
			case responsible:
				back.Reason = string(allocation.ReasonWaitingForResponsible)
			}
			a.run.reasons.release(taskID)
			a.run.reasons.Pool = append(a.run.reasons.Pool, back)
			return nil
		}); err != nil {
			return fmt.Errorf("go away: %w", err)
		}
		// A run keeps no Energy for an away Resident: their day reads as a rest day.
		delete(a.run.reasons.Energy, residentID)
		return writeReasons(ctx, a.tx, a.run.id, a.run.reasons)
	})
}

// Take gives the Resident a Task from today's pool, as a taken assignment. It
// may go over the Resident's Energy (they chose it), but never over a
// Restriction or the Chore's allowed weekdays: the same referee that checks
// every plan decides that. A Task for two people cannot be taken (ErrTwoPersonTask).
func (p *Planner) Take(ctx context.Context, homeID, residentID, taskID string, now time.Time) error {
	return p.act(ctx, homeID, now, "take", func(a *acting) error {
		if err := a.requirePlan(); err != nil {
			return err
		}
		ts, err := lockTask(ctx, a.tx, homeID, taskID)
		if err != nil {
			return err
		}
		if ts.done {
			return ErrAlreadyDone
		}
		assigned, err := assignedToday(ctx, a.tx, a.run.id, taskID)
		if err != nil {
			return err
		}
		if assigned {
			return ErrNotInPool
		}
		return a.takeFromPool(ctx, residentID, taskID, ts)
	})
}

// claimPoolTask takes a Task the Resident does not hold, so Complete can finish
// it in the same transaction. A Task assigned to someone today is ErrNotYours.
// Unlike Take it does not call the referee: a Resident records what they did,
// whatever their Restrictions say (ErrTwoPersonTask still holds).
func (a *acting) claimPoolTask(ctx context.Context, residentID, taskID string, ts taskState) error {
	assigned, err := assignedToday(ctx, a.tx, a.run.id, taskID)
	if err != nil {
		return err
	}
	if assigned {
		return ErrNotYours
	}
	if ts.people > 1 {
		return ErrTwoPersonTask
	}
	return a.writeTaken(ctx, residentID, taskID)
}

// takeFromPool is Take's path for an open pool Task: the checks (a Task for two
// people, then the referee) and then the write Complete shares. The caller has
// locked the Task and found it open and unassigned today.
func (a *acting) takeFromPool(ctx context.Context, residentID, taskID string, ts taskState) error {
	if ts.people > 1 {
		return ErrTwoPersonTask
	}
	if err := a.mayDo(ctx, residentID, taskID, ReasonTaken); err != nil {
		return err
	}
	return a.writeTaken(ctx, residentID, taskID)
}

// writeTaken assigns the pool Task to the Resident.
func (a *acting) writeTaken(ctx context.Context, residentID, taskID string) error {
	taken := allocation.Assignment{TaskID: taskID, ResidentID: residentID, Reason: ReasonTaken}
	if err := insertAssignments(ctx, a.tx, a.run.id, []allocation.Assignment{taken}); err != nil {
		return fmt.Errorf("take: %w", err)
	}
	a.run.reasons.take(taskID)
	return writeReasons(ctx, a.tx, a.run.id, a.run.reasons)
}

// mayDo has the referee look at a plan of only this Task for only this
// Resident, and turns what it finds into ErrRestricted. Going over Energy is
// the one thing a Resident may choose, so it is not held against them. reason
// is the assignment reason of the action asking (taken).
func (a *acting) mayDo(ctx context.Context, residentID, taskID, reason string) error {
	st, err := loadState(ctx, a.tx, a.home, a.date)
	if err != nil {
		return err
	}
	return mayDoIn(st, residentID, taskID, reason)
}

// mayDoIn is mayDo against a state already loaded, so several checks in one
// action share a single load.
func mayDoIn(st loaded, residentID, taskID, reason string) error {
	all := st.state
	all.Residents = append(slices.Clone(all.Residents), st.away...)
	sub, ok := subState(all, residentID, nil)
	if !ok {
		return fmt.Errorf("check %s: resident %s is not in the home", reason, residentID)
	}
	sub.Tasks = slices.DeleteFunc(sub.Tasks, func(t allocation.Task) bool { return t.ID != taskID })
	plan := allocation.DayPlan{Assignments: []allocation.Assignment{{TaskID: taskID, ResidentID: residentID, Reason: allocation.Reason(reason)}}}
	for _, v := range allocation.Check(plan, sub) {
		switch v.Kind {
		case allocation.OverEnergy:
		case allocation.NotResponsible:
			// Responsibility binds Allocation, not Residents (docs/adr/0025).
		case allocation.WrongResidentCount:
			// Only a re-plan asks about a two-person Task, one half at a time.
		case allocation.BrokenRestriction, allocation.WeekdayNotAllowed:
			return ErrRestricted
		default:
			return fmt.Errorf("check %s: referee: %s", reason, v.Detail)
		}
	}
	return nil
}

// Complete records the Completion of a Task the Resident holds today: who did it and when, on the Home's local date. The Task is
// done, so the Chore's next Task opens by the schedule (a build-up Chore starts
// again at its base Effort). The Completion lists every Resident the Task was
// given to, so either partner of a two-person Task completes it for both.
// Nobody else can complete it afterwards (ErrAlreadyDone).
//
// A Task in the pool is taken and completed in the same transaction, through
// the write Take uses, so it adds a taken assignment. A Task
// for two people cannot be (ErrTwoPersonTask), but no Restriction or weekday
// refuses it: it records what happened, and only Take holds the referee. A
// refusal leaves nothing behind. A Task someone else holds is ErrNotYours; with
// no plan today it is ErrNoPlanToday.
func (p *Planner) Complete(ctx context.Context, homeID, residentID, taskID string, now time.Time) error {
	return p.act(ctx, homeID, now, "complete", func(a *acting) error {
		ts, err := lockTask(ctx, a.tx, homeID, taskID)
		if err != nil {
			return err
		}
		if ts.done {
			return ErrAlreadyDone
		}
		if err := a.requirePlan(); err != nil {
			return err
		}
		mine, err := holds(ctx, a.tx, a.run.id, taskID, residentID)
		if err != nil {
			return err
		}
		if !mine {
			if err := a.claimPoolTask(ctx, residentID, taskID, ts); err != nil {
				return err
			}
		}
		var completionID string
		err = a.tx.QueryRow(ctx, `
			INSERT INTO completions (task_id, completed_at, completed_on, home_id) VALUES ($1, $2, $3, $4) RETURNING id`,
			taskID, a.now, a.date.Time(), a.home).Scan(&completionID)
		if err != nil {
			return fmt.Errorf("complete: %w", err)
		}
		// The Completion lists every Resident the run gave the Task to: either
		// partner of a two-person Task records it for both.
		if _, err := a.tx.Exec(ctx, `
			INSERT INTO completion_residents (completion_id, resident_id)
			SELECT $1, resident_id FROM day_plan_assignments WHERE run_id = $2 AND task_id = $3`,
			completionID, a.run.id, taskID); err != nil {
			return fmt.Errorf("complete: %w", err)
		}
		// The check constraint pairs the status with the closing date.
		if _, err := a.tx.Exec(ctx, `UPDATE tasks SET status = 'done', closed_on = $2 WHERE id = $1`,
			taskID, a.date.Time()); err != nil {
			return fmt.Errorf("complete: %w", err)
		}
		return nil
	})
}
