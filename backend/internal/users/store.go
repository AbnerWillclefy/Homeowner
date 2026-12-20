// Package users stores Users, the people with an account (see GLOSSARY.md).
package users

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/identity"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/onboarding"
)

// User is a person with an account.
type User = identity.User

// Store keeps Users in the users table.
type Store struct {
	db *pgxpool.Pool
}

// NewStore returns a Store over db.
func NewStore(db *pgxpool.Pool) *Store { return &Store{db: db} }

// FindOrCreate returns the User with the Cognito subject sub, creating it on
// first sight and refreshing the email (it can change in Cognito; the subject
// is the identity). It is one statement, so two simultaneous first requests
// create exactly one row and both get it. now comes from the injected clock.
func (s *Store) FindOrCreate(ctx context.Context, sub, email string, now time.Time) (User, error) {
	u := User{CognitoSub: sub}
	err := s.db.QueryRow(ctx, `
		INSERT INTO users (cognito_sub, email, created_at, updated_at)
		VALUES ($1, $2, $3, $3)
		ON CONFLICT (cognito_sub) DO UPDATE
		SET email = EXCLUDED.email,
		    updated_at = EXCLUDED.updated_at
		RETURNING id, email, created_at, display_name, photo_key, nickname`,
		sub, email, now).Scan(&u.ID, &u.Email, &u.CreatedAt, &u.DisplayName, &u.PhotoKey, &u.Nickname)
	if err != nil {
		return User{}, fmt.Errorf("find or create user: %w", err)
	}
	return u, nil
}

// SetDisplayName stores the User's display name; "" clears it.
func (s *Store) SetDisplayName(ctx context.Context, userID, name string, now time.Time) error {
	if _, err := s.db.Exec(ctx, `UPDATE users SET display_name = NULLIF($2, ''), updated_at = $3 WHERE id = $1`,
		userID, name, now); err != nil {
		return fmt.Errorf("set display name: %w", err)
	}
	return nil
}

// ErrNicknameTaken is a nickname another User already has, in any case.
var ErrNicknameTaken = errors.New("nickname taken")

// SetNickname opts the User in to the ranking under nickname, or renames them.
// The unique index decides who owns a nickname, so there is no check first
// that two requests could race past.
func (s *Store) SetNickname(ctx context.Context, userID, nickname string, now time.Time) error {
	_, err := s.db.Exec(ctx, `UPDATE users SET nickname = $2, updated_at = $3 WHERE id = $1`, userID, nickname, now)
	var pg *pgconn.PgError
	if errors.As(err, &pg) && pg.Code == "23505" {
		return ErrNicknameTaken
	}
	if err != nil {
		return fmt.Errorf("set nickname: %w", err)
	}
	return nil
}

// ClearNickname opts the User out of the ranking. Nothing of it is kept.
func (s *Store) ClearNickname(ctx context.Context, userID string, now time.Time) error {
	if _, err := s.db.Exec(ctx, `UPDATE users SET nickname = NULL, updated_at = $2 WHERE id = $1`, userID, now); err != nil {
		return fmt.Errorf("clear nickname: %w", err)
	}
	return nil
}

// OnboardingStep returns the last onboarding step the User completed or
// skipped, "done", or "" when they have not started.
func (s *Store) OnboardingStep(ctx context.Context, userID string) (string, error) {
	var step *string
	if err := s.db.QueryRow(ctx, `SELECT onboarding_step FROM users WHERE id = $1`, userID).Scan(&step); err != nil {
		return "", fmt.Errorf("read onboarding step: %w", err)
	}
	if step == nil {
		return "", nil
	}
	return *step, nil
}

// AdvanceOnboarding stores step as the User's progress only if that moves it
// forward: it is one conditional UPDATE, not a read and a write, so two tabs
// racing cannot move progress backwards. Only not started and the steps
// before step (onboarding.Before) may be replaced. It returns the stored step
// afterwards, which is the old one when nothing moved.
func (s *Store) AdvanceOnboarding(ctx context.Context, userID, step string, now time.Time) (string, error) {
	moved, err := AdvanceOnboardingIn(ctx, s.db, userID, step, now)
	if err != nil {
		return "", err
	}
	if moved {
		return step, nil
	}
	return s.OnboardingStep(ctx, userID)
}

// Execer is what a pool or a transaction offers for writing.
type Execer interface {
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
}

// SetPhotoKey stores key as the User's photo and returns the previous key
// (nil when there was none). It is one statement that locks the row while it
// reads the old key, so two simultaneous confirms each get the right key to
// delete.
func (s *Store) SetPhotoKey(ctx context.Context, userID, key string, now time.Time) (*string, error) {
	return s.swapPhotoKey(ctx, userID, &key, now)
}

// ClearPhotoKey removes the User's photo and returns the previous key.
func (s *Store) ClearPhotoKey(ctx context.Context, userID string, now time.Time) (*string, error) {
	return s.swapPhotoKey(ctx, userID, nil, now)
}

func (s *Store) swapPhotoKey(ctx context.Context, userID string, key *string, now time.Time) (*string, error) {
	var old *string
	err := s.db.QueryRow(ctx, `
		UPDATE users u SET photo_key = $2, updated_at = $3
		FROM (SELECT photo_key FROM users WHERE id = $1 FOR UPDATE) old
		WHERE u.id = $1
		RETURNING old.photo_key`, userID, key, now).Scan(&old)
	if err != nil {
		return nil, fmt.Errorf("swap photo key: %w", err)
	}
	return old, nil
}

// AdvanceOnboardingIn is the conditional UPDATE behind AdvanceOnboarding, on
// ex so a caller can do it in its own transaction. It reports whether progress
// moved.
func AdvanceOnboardingIn(ctx context.Context, ex Execer, userID, step string, now time.Time) (bool, error) {
	tag, err := ex.Exec(ctx, `
		UPDATE users SET onboarding_step = $2, updated_at = $4
		WHERE id = $1 AND (onboarding_step IS NULL OR onboarding_step = ANY($3))`,
		userID, step, onboarding.Before(step), now)
	if err != nil {
		return false, fmt.Errorf("advance onboarding: %w", err)
	}
	return tag.RowsAffected() == 1, nil
}

// JoinedByInvite reports whether the User's current Home is one they joined
// through an Invite. False for a creator, for a User with no Home, and for a
// joiner who left and made a new Home (the Invite names the old one).
func (s *Store) JoinedByInvite(ctx context.Context, userID string) (bool, error) {
	var joined bool
	err := s.db.QueryRow(ctx, `
		SELECT EXISTS (
			SELECT 1 FROM invites i JOIN residents r ON r.home_id = i.home_id
			WHERE i.used_by = $1 AND r.user_id = $1)`, userID).Scan(&joined)
	if err != nil {
		return false, fmt.Errorf("read joined by invite: %w", err)
	}
	return joined, nil
}
