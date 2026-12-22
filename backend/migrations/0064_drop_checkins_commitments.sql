-- Contract step of the Check-in and Commitment removal (#1157): the tables no
-- code reads any more (#1189) are dropped, and so are the reminder Nudges.
--
-- DESTRUCTIVE: the Check-ins, their day-only Restrictions, the Commitments and
-- the checkin_reminder Nudges are deleted. Down cannot bring them back; only a
-- Neon point-in-time restore can.
--
-- Deploy order matters because migrations run before the new code goes live.
-- In production, promote the commit with #1189 first and this one in a later
-- promotion.

-- +goose Up
DELETE FROM nudges WHERE kind = 'checkin_reminder';
ALTER TABLE nudges DROP CONSTRAINT nudges_kind_check;
ALTER TABLE nudges ADD CONSTRAINT nudges_kind_check CHECK (kind IN ('day_plan_ready'));

DROP TABLE checkin_demand_restrictions;
DROP TABLE checkins;
DROP TABLE task_residents;

-- +goose Down
-- The dropped rows are not restored: the three tables come back empty.
ALTER TABLE nudges DROP CONSTRAINT nudges_kind_check;
ALTER TABLE nudges ADD CONSTRAINT nudges_kind_check CHECK (kind IN ('checkin_reminder', 'day_plan_ready'));

CREATE TABLE task_residents (
    task_id      uuid        NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
    resident_id  uuid        NOT NULL REFERENCES residents (id) ON DELETE CASCADE,
    committed_on date        NOT NULL,
    committed_at timestamptz NOT NULL,
    PRIMARY KEY (task_id, resident_id, committed_on)
);

CREATE INDEX task_residents_resident_id_idx ON task_residents (resident_id);

CREATE TABLE checkins (
    id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    resident_id  uuid        NOT NULL REFERENCES residents (id) ON DELETE CASCADE,
    checkin_date date        NOT NULL,
    level        text        NOT NULL CHECK (level IN ('drained', 'low', 'normal', 'energized')),
    created_at   timestamptz NOT NULL,
    updated_at   timestamptz NOT NULL,
    UNIQUE (resident_id, checkin_date)
);

CREATE TABLE checkin_demand_restrictions (
    checkin_id uuid NOT NULL REFERENCES checkins (id) ON DELETE CASCADE,
    demand     text NOT NULL,
    PRIMARY KEY (checkin_id, demand)
);
