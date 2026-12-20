// The ranks store reads a User's days from the Day Plans and the Completions.
// Nothing is stored: points and tier are computed on read by the pure rule in
// ranks.go, so there is nothing to backfill and no drift. The whole history is
// replayed on every read until #1165 settles old days into a ledger.

package ranks

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/allocation"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/dayplan"
)

// Store reads ranks.
type Store struct{ db *pgxpool.Pool }

// NewStore returns a Store over db.
func NewStore(db *pgxpool.Pool) *Store { return &Store{db: db} }

// zonesQuery gives the timezone of each User's Home; a User with no Home has no row.
const zonesQuery = `
SELECT r.user_id::text, h.timezone
FROM residents r JOIN homes h ON h.id = r.home_id
WHERE r.user_id = ANY($1::uuid[])`

// proposedQuery gives one row per proposal of a plan day: an assignment of that
// day's run that is not taken, with whether its Task was completed that day by
// that Resident (followed) and the Effort it pays. A refused Task has no row.
// Dates are the Home's local dates already, so there is no timezone arithmetic.
const proposedQuery = `
SELECT r.user_id::text, ar.plan_date, a.reason = $2,
       EXISTS (SELECT 1 FROM completions k
               JOIN completion_residents cr ON cr.completion_id = k.id
               WHERE k.task_id = a.task_id AND k.completed_on = ar.plan_date AND cr.resident_id = r.id),
       LEAST(t.current_effort, c.base_effort)::int
FROM residents r
JOIN day_plan_assignments a ON a.resident_id = r.id
JOIN allocation_runs ar ON ar.id = a.run_id
JOIN tasks t ON t.id = a.task_id
JOIN chores c ON c.id = t.chore_id
WHERE r.user_id = ANY($1::uuid[]) AND a.reason <> $3`

// completedQuery gives the days each User is on any Completion.
const completedQuery = `
SELECT DISTINCT r.user_id::text, k.completed_on
FROM residents r
JOIN completion_residents cr ON cr.resident_id = r.id
JOIN completions k ON k.id = cr.completion_id
WHERE r.user_id = ANY($1::uuid[])`

const awayQuery = `
SELECT user_id::text, starts_on, ends_on FROM user_away_periods WHERE user_id = ANY($1::uuid[])`

// Reading is a User's standing on their Home's local date.
type Reading struct {
	// Today is the Home-local date; the zero Date when the User has no Home.
	Today allocation.Date
	// HasHome says Today and State mean something.
	HasHome bool
	State   State
	// Timeline is every day from the first fact to today.
	Timeline []State
}

// ReadFor replays every User of userIDs up to the local date of their Home at
// now, in a fixed number of queries however many there are. Every id has an
// entry; one with no Home or no history reads as zero points, Bronze.
func (s *Store) ReadFor(ctx context.Context, userIDs []string, now time.Time) (map[string]Reading, error) {
	fail := func(err error) (map[string]Reading, error) { return nil, fmt.Errorf("ranks: read history: %w", err) }
	out := make(map[string]Reading, len(userIDs))
	for _, id := range userIDs {
		out[id] = Reading{}
	}
	rows, err := s.db.Query(ctx, zonesQuery, userIDs)
	if err != nil {
		return fail(err)
	}
	for rows.Next() {
		var id, zone string
		if err := rows.Scan(&id, &zone); err != nil {
			rows.Close()
			return fail(err)
		}
		today, err := dayplan.LocalDate(zone, now)
		if err != nil {
			rows.Close()
			return fail(err)
		}
		out[id] = Reading{Today: today, HasHome: true}
	}
	if err := rows.Err(); err != nil {
		return fail(err)
	}

	type key struct {
		user string
		date allocation.Date
	}
	days := map[key]*Day{}
	order := map[string][]key{}
	day := func(user string, date allocation.Date) *Day {
		k := key{user, date}
		if days[k] == nil {
			days[k] = &Day{Date: date}
			order[user] = append(order[user], k)
		}
		return days[k]
	}

	if rows, err = s.db.Query(ctx, proposedQuery, userIDs, string(allocation.ReasonRescueDay), dayplan.ReasonTaken); err != nil {
		return fail(err)
	}
	for rows.Next() {
		var (
			id               string
			on               time.Time
			rescue, followed bool
			effort           int
		)
		if err := rows.Scan(&id, &on, &rescue, &followed, &effort); err != nil {
			rows.Close()
			return fail(err)
		}
		d := day(id, allocation.DateOf(on))
		d.Proposed = true
		if followed {
			d.Effort += effort
			if rescue {
				d.Rescue++
			}
		}
	}
	if err := rows.Err(); err != nil {
		return fail(err)
	}

	if rows, err = s.db.Query(ctx, completedQuery, userIDs); err != nil {
		return fail(err)
	}
	for rows.Next() {
		var (
			id string
			on time.Time
		)
		if err := rows.Scan(&id, &on); err != nil {
			rows.Close()
			return fail(err)
		}
		day(id, allocation.DateOf(on)).Completed = true
	}
	if err := rows.Err(); err != nil {
		return fail(err)
	}

	type period struct{ from, to allocation.Date }
	away := map[string][]period{}
	if rows, err = s.db.Query(ctx, awayQuery, userIDs); err != nil {
		return fail(err)
	}
	for rows.Next() {
		var (
			id       string
			from, to time.Time
		)
		if err := rows.Scan(&id, &from, &to); err != nil {
			rows.Close()
			return fail(err)
		}
		away[id] = append(away[id], period{allocation.DateOf(from), allocation.DateOf(to)})
	}
	if err := rows.Err(); err != nil {
		return fail(err)
	}

	for id, r := range out {
		if !r.HasHome {
			continue
		}
		list := make([]Day, 0, len(order[id]))
		for _, k := range order[id] {
			d := *days[k]
			for _, p := range away[id] {
				d.Away = d.Away || (d.Date >= p.from && d.Date <= p.to)
			}
			list = append(list, d)
		}
		r.Timeline = Replay(list, r.Today)
		r.State = Current(r.Timeline)
		out[id] = r
	}
	return out, nil
}

// Read is ReadFor for one User, so GET /me/rank and the lists cannot diverge.
func (s *Store) Read(ctx context.Context, userID string, now time.Time) (Reading, error) {
	readings, err := s.ReadFor(ctx, []string{userID}, now)
	return readings[userID], err
}
