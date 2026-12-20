-- The rank ledger (#1165, epic #1158): the Allocation tick settles every day
-- older than the 30-day correction window (ADR 0018) into one row per User and
-- day, so what a Resident earned stays theirs after a Chore is deleted or they
-- leave a Home. Expand only: one new table and one new column.
--
-- A row stores the day's raw signed amount and the running state after it, so
-- a read starts from the User's last row and replays only the live days. A
-- retuned constant then changes only unsettled days: settled states are never
-- recomputed. A row exists for every date from the User's first fact up to the
-- settled boundary, facts or not, so max(day) is the watermark.
--
-- users.rank_seen_tier is the highest tier whose rank-up moment the User saw
-- (0 Bronze to 4 Diamond); NULL reads as Bronze.

-- +goose Up
CREATE TABLE rank_days (
    user_id         uuid     NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    day             date     NOT NULL,
    amount          integer  NOT NULL,
    points          integer  NOT NULL CHECK (points >= 0),
    tier            smallint NOT NULL CHECK (tier BETWEEN 0 AND 4),
    protected_until date,
    empty_run       smallint NOT NULL CHECK (empty_run >= 0),
    PRIMARY KEY (user_id, day)
);

ALTER TABLE users ADD COLUMN rank_seen_tier smallint CHECK (rank_seen_tier BETWEEN 0 AND 4);

-- +goose Down
ALTER TABLE users DROP COLUMN rank_seen_tier;
DROP TABLE rank_days;
