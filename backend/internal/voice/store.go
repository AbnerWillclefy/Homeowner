package voice

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/allocation"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/dayplan"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/llmalloc"
)

type querier interface {
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// reserveCall takes one of the User's limit voice calls for date, the Home's
// local date, and returns the new count; ok is false when none is left. One
// statement inserts or increments, and the WHERE on the conflict update refuses
// at the limit, so concurrent callers can never go past it. Run it on the pool,
// not in a transaction: a rollback must not give back a call that was paid for.
func reserveCall(ctx context.Context, q querier, userID string, date allocation.Date, limit int) (calls int, ok bool, err error) {
	err = q.QueryRow(ctx, `
		INSERT INTO voice_calls (user_id, call_date, calls) VALUES ($1, $2, 1)
		ON CONFLICT (user_id, call_date) DO UPDATE SET calls = voice_calls.calls + 1
		WHERE voice_calls.calls < $3
		RETURNING calls`, userID, date.Time(), limit).Scan(&calls)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, false, nil
	}
	if err != nil {
		return 0, false, fmt.Errorf("reserve voice call: %w", err)
	}
	return calls, true, nil
}

// Store counts voice calls and records their events. The Chores are read with
// chores.ListIn and today's Tasks with dayplan.Store.Today, on the same pool.
type Store struct {
	db   *pgxpool.Pool
	plan *dayplan.Store
}

// NewStore returns a Store over db.
func NewStore(db *pgxpool.Pool) *Store { return &Store{db: db, plan: dayplan.NewStore(db)} }

// event is one llm_call_events row of voice: counts and cost only, never words.
type event struct {
	now, day       time.Time
	outcome        string
	usage          *llmalloc.Usage
	latency        time.Duration
	called         bool
	sent, accepted int
}

const eventInsertTimeout = 5 * time.Second

// record writes the row, best effort, as finance's recordEvent does. A failure
// logs the outcome and never the error, which could carry response text.
func (s *Store) record(ctx context.Context, log *slog.Logger, homeID, model string, e event) {
	var in, out, cost, latency, accepted *int64
	if u := e.usage; u != nil {
		model = u.Model
		in, out = &u.InputTokens, &u.OutputTokens
		if c, ok := llmalloc.Prices.Estimate(u); ok {
			cost = &c
		}
	}
	if e.called {
		ms := e.latency.Milliseconds()
		latency = &ms
	}
	if e.outcome == "accepted" {
		n := int64(e.accepted)
		accepted = &n
	}
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), eventInsertTimeout)
	defer cancel()
	_, err := s.db.Exec(ctx, `
		INSERT INTO llm_call_events (created_at, local_date, home_id, service, model, outcome, latency_ms,
		                             input_tokens, output_tokens, est_cost_micros, items_sent, items_accepted)
		VALUES ($1, $2, $3, 'voice', $4, $5, $6, $7, $8, $9, $10, $11)`,
		e.now, e.day, homeID, model, e.outcome, latency, in, out, cost, e.sent, accepted)
	if err != nil {
		log.Warn("llm call event not recorded", "service", "voice", "outcome", e.outcome)
	}
}

// usedCalls is how many of the User's calls are spent on date, the Home's
// local date. No row means none.
func usedCalls(ctx context.Context, q querier, userID string, date allocation.Date) (int, error) {
	var calls int
	err := q.QueryRow(ctx, `SELECT calls FROM voice_calls WHERE user_id = $1 AND call_date = $2`,
		userID, date.Time()).Scan(&calls)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return 0, fmt.Errorf("read voice calls: %w", err)
	}
	return calls, nil
}

// residents lists the Home's Residents in the order they joined, with the
// display name each chose. The email is never read: voice names nobody by it.
func (s *Store) residents(ctx context.Context, homeID string) ([]resident, error) {
	rows, err := s.db.Query(ctx, `
		SELECT r.id, NULLIF(u.display_name, '') FROM residents r JOIN users u ON u.id = r.user_id
		WHERE r.home_id = $1 ORDER BY r.created_at, r.id`, homeID)
	if err != nil {
		return nil, fmt.Errorf("read voice residents: %w", err)
	}
	defer rows.Close()
	var out []resident
	for rows.Next() {
		var r resident
		if err := rows.Scan(&r.id, &r.name); err != nil {
			return nil, fmt.Errorf("read voice residents: %w", err)
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

// lastDone maps each Chore of the Home that has a Completion to its latest
// Home-local day, all-time: recordedSince's 30 days would hide older ones.
func (s *Store) lastDone(ctx context.Context, homeID string) (map[string]allocation.Date, error) {
	rows, err := s.db.Query(ctx, `
		SELECT t.chore_id, max(k.completed_on) FROM completions k
		JOIN tasks t ON t.id = k.task_id JOIN chores c ON c.id = t.chore_id
		WHERE c.home_id = $1 GROUP BY t.chore_id`, homeID)
	if err != nil {
		return nil, fmt.Errorf("read voice last completions: %w", err)
	}
	defer rows.Close()
	out := map[string]allocation.Date{}
	for rows.Next() {
		var id string
		var on time.Time
		if err := rows.Scan(&id, &on); err != nil {
			return nil, fmt.Errorf("read voice last completions: %w", err)
		}
		out[id] = allocation.DateOf(on)
	}
	return out, rows.Err()
}

// recordedSince lists the Chores of the Home with a Completion on or after
// from, by Home-local day, for alreadyRecorded.
func (s *Store) recordedSince(ctx context.Context, homeID string, from allocation.Date) (map[recordedOn]bool, error) {
	rows, err := s.db.Query(ctx, `
		SELECT t.chore_id, k.completed_on FROM completions k
		JOIN tasks t ON t.id = k.task_id JOIN chores c ON c.id = t.chore_id
		WHERE c.home_id = $1 AND k.completed_on >= $2`, homeID, from.Time())
	if err != nil {
		return nil, fmt.Errorf("read voice completions: %w", err)
	}
	defer rows.Close()
	out := map[recordedOn]bool{}
	for rows.Next() {
		var k recordedOn
		var on time.Time
		if err := rows.Scan(&k.choreID, &on); err != nil {
			return nil, fmt.Errorf("read voice completions: %w", err)
		}
		k.on = allocation.DateOf(on)
		out[k] = true
	}
	return out, rows.Err()
}
