-- A Resident's away period (#1163, epic #1158): from one Home-local date to
-- another, inclusive, they get no Day Plan and lose no points. Expand only: one
-- new table, nothing existing changes.
--
-- Past periods stay as history: the ranks rule judges a day up to 30 days later
-- and must still know the day was away. The rule "at most one period of a User
-- has ends_on >= today" is kept in Go under a lock on the users row, not here,
-- because "today" is the Home's local date.
--
-- Rows go with the User (ON DELETE CASCADE). The dates are never shown to
-- housemates.

-- +goose Up
CREATE TABLE user_away_periods (
    id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    starts_on  date        NOT NULL,
    ends_on    date        NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (ends_on >= starts_on)
);
CREATE INDEX user_away_periods_user_ends_idx ON user_away_periods (user_id, ends_on);

-- +goose Down
DROP TABLE user_away_periods;
