-- The weekly_insight push (#1177) is a new nudges kind. Expand only: the CHECK
-- widens. Epic #1157's contract migration also edits this CHECK (it drops
-- checkin_reminder); whichever lands second must keep the other's change, so its
-- list must include weekly_insight.

-- +goose Up
ALTER TABLE nudges DROP CONSTRAINT nudges_kind_check;
ALTER TABLE nudges ADD CONSTRAINT nudges_kind_check CHECK (kind IN ('day_plan_ready', 'weekly_insight'));

-- +goose Down
DELETE FROM nudges WHERE kind = 'weekly_insight';
ALTER TABLE nudges DROP CONSTRAINT nudges_kind_check;
ALTER TABLE nudges ADD CONSTRAINT nudges_kind_check CHECK (kind IN ('day_plan_ready'));
