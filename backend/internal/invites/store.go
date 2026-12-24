package invites

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/homes"
)

const uniqueViolation = "23505"

// Store keeps Invites in the invites table. It imports homes, never the other
// way round.
type Store struct {
	db *pgxpool.Pool
}

// NewStore returns a Store over db.
func NewStore(db *pgxpool.Pool) *Store { return &Store{db: db} }

// Create makes an Invite to homeID for residentID and returns the token, which
// exists nowhere else and is shown once, and when it expires. It first deletes
// the unused Invite replaces names, if it is this Home's (anything else is
// nothing to revoke, never an error), then deletes the Home's oldest open
// Invite when MaxOpenPerHome are open, so a Home is never locked out.
func (s *Store) Create(ctx context.Context, homeID, residentID, replaces string, now time.Time) (string, time.Time, error) {
	token, hash, err := newToken()
	if err != nil {
		return "", time.Time{}, err
	}
	expiresAt := now.Add(Validity)

	tx, err := s.db.Begin(ctx)
	if err != nil {
		return "", time.Time{}, fmt.Errorf("create invite: %w", err)
	}
	defer tx.Rollback(ctx) //nolint:errcheck // a no-op after Commit

	// Serialise creators for this Home so the cap holds; joiners are not
	// blocked (NO KEY UPDATE does not conflict with their foreign key checks).
	if _, err := tx.Exec(ctx, `SELECT 1 FROM homes WHERE id = $1 FOR NO KEY UPDATE`, homeID); err != nil {
		return "", time.Time{}, fmt.Errorf("lock home: %w", err)
	}
	// No extra lock against Accept: its claim and these deletes both test
	// used_at IS NULL, so whichever commits first wins and the other skips the row.
	if hash, ok := hashToken(replaces); ok {
		if _, err := tx.Exec(ctx, `
			DELETE FROM invites WHERE token_hash = $1 AND home_id = $2 AND used_at IS NULL`, hash, homeID); err != nil {
			return "", time.Time{}, fmt.Errorf("revoke replaced invite: %w", err)
		}
	}
	var open int
	err = tx.QueryRow(ctx, `
		SELECT count(*) FROM invites
		WHERE home_id = $1 AND used_at IS NULL AND expires_at > $2`, homeID, now).Scan(&open)
	if err != nil {
		return "", time.Time{}, fmt.Errorf("count open invites: %w", err)
	}
	if open >= MaxOpenPerHome {
		_, err = tx.Exec(ctx, `
			DELETE FROM invites WHERE used_at IS NULL AND id = (
				SELECT id FROM invites
				WHERE home_id = $1 AND used_at IS NULL AND expires_at > $2
				ORDER BY created_at, id LIMIT 1)`, homeID, now)
		if err != nil {
			return "", time.Time{}, fmt.Errorf("retire oldest invite: %w", err)
		}
	}
	_, err = tx.Exec(ctx, `
		INSERT INTO invites (home_id, token_hash, created_by, created_at, expires_at)
		VALUES ($1, $2, $3, $4, $5)`, homeID, hash, residentID, now, expiresAt)
	if err != nil {
		return "", time.Time{}, fmt.Errorf("insert invite: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return "", time.Time{}, fmt.Errorf("create invite: %w", err)
	}
	return token, expiresAt, nil
}

// Lookup reports when a still usable Invite expires, without writing. livesHere says that userID is a Resident of
// the Invite's Home; it is false for a signed-out caller, who has no userID. Errors: ErrNotFound, ErrUsed, ErrExpired.
func (s *Store) Lookup(ctx context.Context, token, userID string, now time.Time) (expiresAt time.Time, livesHere bool, err error) {
	hash, ok := hashToken(token)
	if !ok {
		return time.Time{}, false, ErrNotFound
	}
	expiresAt, err = s.state(ctx, s.db, hash, now)
	if err != nil || userID == "" {
		return expiresAt, false, err
	}
	err = s.db.QueryRow(ctx, `
		SELECT EXISTS (SELECT 1 FROM invites i JOIN residents r ON r.home_id = i.home_id
		WHERE i.token_hash = $1 AND r.user_id = $2)`, hash, userID).Scan(&livesHere)
	if err != nil {
		return time.Time{}, false, fmt.Errorf("look up invite's home: %w", err)
	}
	return expiresAt, livesHere, nil
}

type queryer interface {
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// state returns the Invite's expiry when it can still be accepted.
func (s *Store) state(ctx context.Context, q queryer, hash []byte, now time.Time) (time.Time, error) {
	var usedAt *time.Time
	var expiresAt time.Time
	err := q.QueryRow(ctx, `SELECT used_at, expires_at FROM invites WHERE token_hash = $1`, hash).Scan(&usedAt, &expiresAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return time.Time{}, ErrNotFound
	}
	if err != nil {
		return time.Time{}, fmt.Errorf("look up invite: %w", err)
	}
	return expiresAt, check(usedAt, expiresAt, now)
}

// Accept makes userID a Resident of the Invite's Home, in one transaction, so
// a failure never uses the Invite up. A User who lives in another Home must
// pass confirmLeave; the leave happens in the same transaction. Errors:
// ErrNotFound, ErrUsed, ErrExpired, ErrAlreadyHere, ErrWouldLeaveHome, and
// homes.ErrAlreadyResident when the User joined a Home concurrently.
func (s *Store) Accept(ctx context.Context, userID, token string, confirmLeave bool, now time.Time) (homes.Membership, error) {
	hash, ok := hashToken(token)
	if !ok {
		return homes.Membership{}, ErrNotFound
	}
	tx, err := s.db.Begin(ctx)
	if err != nil {
		return homes.Membership{}, fmt.Errorf("accept invite: %w", err)
	}
	defer tx.Rollback(ctx) //nolint:errcheck // a no-op after Commit

	// The claim is the single-use guard: of two simultaneous accepts, exactly
	// one updates the row.
	var homeID string
	err = tx.QueryRow(ctx, `
		UPDATE invites SET used_at = $2, used_by = $3
		WHERE token_hash = $1 AND used_at IS NULL AND expires_at > $2
		RETURNING home_id`, hash, now, userID).Scan(&homeID)
	if errors.Is(err, pgx.ErrNoRows) {
		if _, serr := s.state(ctx, tx, hash, now); serr != nil {
			return homes.Membership{}, serr
		}
		return homes.Membership{}, ErrUsed
	}
	if err != nil {
		return homes.Membership{}, fmt.Errorf("claim invite: %w", err)
	}

	var oldResident, oldHome string
	err = tx.QueryRow(ctx, `SELECT id, home_id FROM residents WHERE user_id = $1`, userID).Scan(&oldResident, &oldHome)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
	case err != nil:
		return homes.Membership{}, fmt.Errorf("find current home: %w", err)
	case oldHome == homeID:
		return homes.Membership{}, ErrAlreadyHere
	case !confirmLeave:
		return homes.Membership{}, ErrWouldLeaveHome
	default:
		if err := homes.LeaveTx(ctx, tx, oldResident, oldHome); err != nil {
			return homes.Membership{}, err
		}
	}

	m := homes.Membership{}
	err = tx.QueryRow(ctx, `
		INSERT INTO residents (user_id, home_id, created_at) VALUES ($1, $2, $3)
		RETURNING id`, userID, homeID, now).Scan(&m.ResidentID)
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == uniqueViolation {
		return homes.Membership{}, homes.ErrAlreadyResident
	}
	if err != nil {
		return homes.Membership{}, fmt.Errorf("create resident: %w", err)
	}
	err = tx.QueryRow(ctx, `
		SELECT id, name, timezone, to_char(allocation_time, 'HH24:MI') FROM homes WHERE id = $1`, homeID).
		Scan(&m.Home.ID, &m.Home.Name, &m.Home.Timezone, &m.Home.AllocationTime)
	if err != nil {
		return homes.Membership{}, fmt.Errorf("load home: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return homes.Membership{}, fmt.Errorf("accept invite: %w", err)
	}
	return m, nil
}
