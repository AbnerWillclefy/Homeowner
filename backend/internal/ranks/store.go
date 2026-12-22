// The ranks store reads a User's days. Days older than the 30-day correction
// window are settled by the Allocation tick into the rank_days ledger, one row
// per day with the running state after it; a read starts from the last row and
// replays the live days after it from the Day Plans and the Completions with
// the pure rule in ranks.go. A settled day is never recomputed.

package ranks

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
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
JOIN unnest($1::uuid[], $4::date[]) AS u(id, after) ON u.id = r.user_id
JOIN day_plan_assignments a ON a.resident_id = r.id
JOIN allocation_runs ar ON ar.id = a.run_id
JOIN tasks t ON t.id = a.task_id
JOIN chores c ON c.id = t.chore_id
WHERE ar.plan_date > u.after AND a.reason <> $3`

// completedQuery gives the days each User is on any Completion.
const completedQuery = `
SELECT DISTINCT r.user_id::text, k.completed_on
FROM residents r
JOIN unnest($1::uuid[], $2::date[]) AS u(id, after) ON u.id = r.user_id
JOIN completion_residents cr ON cr.resident_id = r.id
JOIN completions k ON k.id = cr.completion_id
WHERE k.completed_on > u.after`

const awayQuery = `
SELECT user_id::text, starts_on, ends_on FROM user_away_periods WHERE user_id = ANY($1::uuid[])`

// settledQuery gives each User's last settled day: the state a read starts from.
const settledQuery = `
SELECT DISTINCT ON (user_id) user_id::text, day, amount, points, tier, protected_until, empty_run
FROM rank_days WHERE user_id = ANY($1::uuid[]) ORDER BY user_id, day DESC`

// neverSettled is the "after" of a User with no ledger row: every fact counts.
var neverSettled = time.Date(1900, time.January, 1, 0, 0, 0, 0, time.UTC)

// Reading is a User's standing on their Home's local date.
type Reading struct {
	// Today is the Home-local date; the zero Date when the User has no Home.
	Today allocation.Date
	// HasHome says Today and State mean something.
	HasHome bool
	State   State
	// Settled is the User's last ledger row, nil before the first settle.
	Settled *State
	// Timeline is every day after Settled (or from the first fact) to today.
	Timeline []State
}

// ReadFor replays every User of userIDs from their last settled day up to the
// local date of their Home at now, in a fixed number of queries however many
// there are. Every id has an entry; one with no history reads as zero points,
// Bronze, and one with no Home reads as their last settled state.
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

	if rows, err = s.db.Query(ctx, settledQuery, userIDs); err != nil {
		return fail(err)
	}
	for rows.Next() {
		var (
			id         string
			day        time.Time
			until      *time.Time
			tier, runs int16
			st         State
		)
		if err := rows.Scan(&id, &day, &st.Amount, &st.Points, &tier, &until, &runs); err != nil {
			rows.Close()
			return fail(err)
		}
		st.Date, st.Tier, st.Run = allocation.DateOf(day), Tier(tier), int(runs)
		if until != nil {
			st.ProtectedUntil = allocation.DateOf(*until)
		}
		r := out[id]
		r.Settled = &st
		out[id] = r
	}
	if err := rows.Err(); err != nil {
		return fail(err)
	}
	// afters says, for each id in userIDs, the day the facts are read after.
	afters := make([]time.Time, len(userIDs))
	for i, id := range userIDs {
		afters[i] = neverSettled
		if st := out[id].Settled; st != nil {
			afters[i] = st.Date.Time()
		}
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

	if rows, err = s.db.Query(ctx, proposedQuery, userIDs, string(allocation.ReasonRescueDay), dayplan.ReasonTaken, afters); err != nil {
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

	if rows, err = s.db.Query(ctx, completedQuery, userIDs, afters); err != nil {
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
			if r.Settled != nil {
				r.State = *r.Settled
				out[id] = r
			}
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
		r.Timeline = ReplayFrom(r.Settled, list, r.Today)
		r.State = Current(r.Timeline)
		if len(r.Timeline) == 0 && r.Settled != nil {
			r.State = *r.Settled
		}
		out[id] = r
	}
	return out, nil
}

// Read is ReadFor for one User, so GET /me/rank and the lists cannot diverge.
func (s *Store) Read(ctx context.Context, userID string, now time.Time) (Reading, error) {
	readings, err := s.ReadFor(ctx, []string{userID}, now)
	return readings[userID], err
}

// Week is WeekOf for one User's Reading at now: what insight gives the model
// about the reader's week. ok is false when the User has no ranks history.
func (s *Store) Week(ctx context.Context, userID string, start, end allocation.Date, now time.Time) (earned int, from, to string, ok bool, err error) {
	r, err := s.Read(ctx, userID, now)
	if err != nil {
		return 0, "", "", false, err
	}
	earned, f, t, ok := WeekOf(r.Settled, r.Timeline, start, end)
	return earned, f.String(), t.String(), ok, nil
}

// settleDays is the width of the correction window (ADR 0018, with
// dayplan.maxBackDays): a day is settled once it is this many days old.
const settleDays = 30

// settleChunk is how many Users Settle reads and writes at a time.
const settleChunk = 100

const insertSettledQuery = `
INSERT INTO rank_days (user_id, day, amount, points, tier, protected_until, empty_run)
SELECT $1::uuid, * FROM unnest($2::date[], $3::int[], $4::int[], $5::smallint[], $6::date[], $7::smallint[])
ON CONFLICT (user_id, day) DO NOTHING`

// Settle writes into rank_days every day of every User with a Home that is at
// least 30 days old on their Home's local date at now and not yet written. It
// is idempotent: a second run, or a racing one, writes nothing new, because the
// states it computes for a day are the same and ON CONFLICT keeps the first. A
// failure for one User is returned after the others are tried; the next tick
// retries it.
func (s *Store) Settle(ctx context.Context, now time.Time) error {
	rows, err := s.db.Query(ctx, `SELECT DISTINCT user_id::text FROM residents`)
	if err != nil {
		return fmt.Errorf("ranks: list users: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return fmt.Errorf("ranks: list users: %w", err)
	}
	var errs []error
	// Batches commit their rows before the deadline, so a tick that times out
	// still leaves progress for the next one.
	for chunk := range slices.Chunk(ids, settleChunk) {
		if ctx.Err() != nil {
			errs = append(errs, ctx.Err())
			break
		}
		readings, err := s.ReadFor(ctx, chunk, now)
		if err != nil {
			errs = append(errs, err)
			continue
		}
		for id, r := range readings {
			boundary := r.Today - settleDays
			var (
				dayList         []time.Time
				amounts, points []int32
				tiers, runs     []int16
				until           []*time.Time
			)
			for _, st := range r.Timeline {
				if st.Date > boundary {
					break
				}
				dayList = append(dayList, st.Date.Time())
				amounts = append(amounts, int32(st.Amount))
				points = append(points, int32(st.Points))
				tiers = append(tiers, int16(st.Tier))
				runs = append(runs, int16(st.Run))
				var u *time.Time
				if st.ProtectedUntil != 0 {
					t := st.ProtectedUntil.Time()
					u = &t
				}
				until = append(until, u)
			}
			if len(dayList) == 0 {
				continue
			}
			if _, err := s.db.Exec(ctx, insertSettledQuery, id, dayList, amounts, points, tiers, until, runs); err != nil {
				errs = append(errs, fmt.Errorf("ranks: settle user %s: %w", id, err))
			}
		}
	}
	return errors.Join(errs...)
}

// SeenTier is the highest tier whose rank-up the User has seen: Bronze when
// they have seen none.
func (s *Store) SeenTier(ctx context.Context, userID string) (Tier, error) {
	var t int16
	if err := s.db.QueryRow(ctx, `SELECT COALESCE(rank_seen_tier, 0) FROM users WHERE id = $1`, userID).Scan(&t); err != nil {
		return Bronze, fmt.Errorf("ranks: read seen tier: %w", err)
	}
	return Tier(t), nil
}

// MarkSeen stores tier as seen unless a higher one is stored. The one UPDATE
// takes the User's row lock, so two posts cannot lower each other.
func (s *Store) MarkSeen(ctx context.Context, userID string, tier Tier) error {
	if _, err := s.db.Exec(ctx, `UPDATE users SET rank_seen_tier = GREATEST(COALESCE(rank_seen_tier, 0), $2) WHERE id = $1`, userID, int16(tier)); err != nil {
		return fmt.Errorf("ranks: mark tier seen: %w", err)
	}
	return nil
}

// RankingSize is how many rows GET /ranking lists.
const RankingSize = 50

// Entry is one opted-in User's standing.
type Entry struct {
	UserID   string
	Nickname string
	State    State
}

// OptedIn is every User with a nickname and their standing at now, best first:
// points descending, then nickname ascending without case.
// shortcut: computes every opted-in User on each read, add a materialised ranking when opted-in Users reach the thousands.
func (s *Store) OptedIn(ctx context.Context, now time.Time) ([]Entry, error) {
	rows, err := s.db.Query(ctx, `SELECT id::text, nickname FROM users WHERE nickname IS NOT NULL`)
	if err != nil {
		return nil, fmt.Errorf("ranks: list opted in: %w", err)
	}
	entries, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (Entry, error) {
		var e Entry
		return e, r.Scan(&e.UserID, &e.Nickname)
	})
	if err != nil {
		return nil, fmt.Errorf("ranks: list opted in: %w", err)
	}
	ids := make([]string, len(entries))
	for i, e := range entries {
		ids[i] = e.UserID
	}
	readings, err := s.ReadFor(ctx, ids, now)
	if err != nil {
		return nil, err
	}
	for i := range entries {
		entries[i].State = readings[entries[i].UserID].State
	}
	slices.SortFunc(entries, func(a, b Entry) int {
		if a.State.Points != b.State.Points {
			return b.State.Points - a.State.Points
		}
		return strings.Compare(strings.ToLower(a.Nickname), strings.ToLower(b.Nickname))
	})
	return entries, nil
}
