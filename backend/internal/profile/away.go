package profile

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/allocation"
)

// Period is an away period: from StartsOn to EndsOn, both Home-local and inclusive.
type Period struct{ StartsOn, EndsOn allocation.Date }

// Covers reports whether d falls in the period.
func (p Period) Covers(d allocation.Date) bool { return p.StartsOn <= d && d <= p.EndsOn }

// The rules SetAway refuses to break.
var (
	ErrAwayEndBeforeStart = errors.New("away period ends before it starts")
	ErrAwayStartInPast    = errors.New("away period starts in the past")
)

// OpenAway returns, by User id, the current or upcoming away period (EndsOn on
// or after today) of each of userIDs that has one. At most one exists per User.
func OpenAway(ctx context.Context, q Querier, userIDs []string, today allocation.Date) (map[string]Period, error) {
	type row struct {
		user   string
		period Period
	}
	rows, err := q.Query(ctx, `
		SELECT DISTINCT ON (user_id) user_id, starts_on, ends_on FROM user_away_periods
		WHERE user_id = ANY($1) AND ends_on >= $2 ORDER BY user_id, ends_on DESC`, userIDs, today.Time())
	if err != nil {
		return nil, fmt.Errorf("load away: %w", err)
	}
	found, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (x row, err error) {
		var from, to time.Time
		if err := r.Scan(&x.user, &from, &to); err != nil {
			return x, err
		}
		x.period = Period{allocation.DateOf(from), allocation.DateOf(to)}
		return x, nil
	})
	if err != nil {
		return nil, fmt.Errorf("load away: %w", err)
	}
	out := make(map[string]Period, len(found))
	for _, f := range found {
		out[f.user] = f.period
	}
	return out, nil
}

// Away returns the current or upcoming away period of userID at now, in the
// zone of their Home, or nil. A User with no Home has none.
func (s *Store) Away(ctx context.Context, userID string, now time.Time) (*Period, error) {
	var from, to time.Time
	err := s.db.QueryRow(ctx, `
		SELECT a.starts_on, a.ends_on
		FROM user_away_periods a
		JOIN residents r ON r.user_id = a.user_id JOIN homes h ON h.id = r.home_id
		WHERE a.user_id = $1 AND a.ends_on >= ($2::timestamptz AT TIME ZONE h.timezone)::date
		ORDER BY a.ends_on DESC LIMIT 1`, userID, now).Scan(&from, &to)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("load away: %w", err)
	}
	return &Period{allocation.DateOf(from), allocation.DateOf(to)}, nil
}

// lockAway locks the User's row (so two writes cannot leave two open periods),
// reads today in the zone of their Home and the open period, if any.
func lockAway(ctx context.Context, tx pgx.Tx, userID string, now time.Time) (today allocation.Date, open *Period, err error) {
	var day time.Time
	err = tx.QueryRow(ctx, `
		SELECT ($2::timestamptz AT TIME ZONE h.timezone)::date
		FROM users u JOIN residents r ON r.user_id = u.id JOIN homes h ON h.id = r.home_id
		WHERE u.id = $1 FOR UPDATE OF u`, userID, now).Scan(&day)
	if err != nil {
		return 0, nil, fmt.Errorf("lock user: %w", err)
	}
	today = allocation.DateOf(day)
	found, err := OpenAway(ctx, tx, []string{userID}, today)
	if err != nil {
		return 0, nil, err
	}
	if p, ok := found[userID]; ok {
		open = &p
	}
	return today, open, nil
}

// SetAway makes p the User's current or upcoming away period. A running period
// whose start p keeps is edited in place; one whose start p moves is ended
// yesterday and kept as history, so its past days stay away.
func (s *Store) SetAway(ctx context.Context, userID string, p Period, now time.Time) error {
	if p.EndsOn < p.StartsOn {
		return ErrAwayEndBeforeStart
	}
	tx, err := s.db.Begin(ctx)
	if err != nil {
		return fmt.Errorf("set away: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	today, open, err := lockAway(ctx, tx, userID, now)
	if err != nil {
		return fmt.Errorf("set away: %w", err)
	}
	keepsStart := open != nil && open.StartsOn == p.StartsOn
	if p.StartsOn < today && !keepsStart {
		return ErrAwayStartInPast
	}
	if keepsStart {
		_, err = tx.Exec(ctx, `UPDATE user_away_periods SET ends_on = $3 WHERE user_id = $1 AND starts_on = $2 AND ends_on >= $4`,
			userID, p.StartsOn.Time(), p.EndsOn.Time(), today.Time())
	} else if err = endOrDrop(ctx, tx, userID, open, today); err == nil {
		_, err = tx.Exec(ctx, `INSERT INTO user_away_periods (user_id, starts_on, ends_on) VALUES ($1, $2, $3)`,
			userID, p.StartsOn.Time(), p.EndsOn.Time())
	}
	if err != nil {
		return fmt.Errorf("set away: %w", err)
	}
	return tx.Commit(ctx)
}

// ClearAway removes the User's open away period: an upcoming one is deleted, a
// running one ends yesterday so the days already gone stay away. None is fine.
func (s *Store) ClearAway(ctx context.Context, userID string, now time.Time) error {
	tx, err := s.db.Begin(ctx)
	if err != nil {
		return fmt.Errorf("clear away: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	today, open, err := lockAway(ctx, tx, userID, now)
	if err != nil {
		return fmt.Errorf("clear away: %w", err)
	}
	if err := endOrDrop(ctx, tx, userID, open, today); err != nil {
		return fmt.Errorf("clear away: %w", err)
	}
	return tx.Commit(ctx)
}

// endOrDrop closes the open period: deleted when it has not started before
// today, otherwise ended yesterday. nil is a no-op.
func endOrDrop(ctx context.Context, tx pgx.Tx, userID string, open *Period, today allocation.Date) error {
	if open == nil {
		return nil
	}
	if open.StartsOn >= today {
		_, err := tx.Exec(ctx, `DELETE FROM user_away_periods WHERE user_id = $1 AND ends_on >= $2`, userID, today.Time())
		return err
	}
	_, err := tx.Exec(ctx, `UPDATE user_away_periods SET ends_on = $3 WHERE user_id = $1 AND ends_on >= $2`,
		userID, today.Time(), (today - 1).Time())
	return err
}
