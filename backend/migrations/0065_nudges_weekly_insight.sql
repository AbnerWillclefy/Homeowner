-- The weekly_insight push (#1177) is a new nudges kind. Expand only: the CHECK
-- widens from 0064's ('day_plan_ready').

-- +goose Up
ALTER TABLE nudges DROP CONSTRAINT nudges_kind_check;
ALTER TABLE nudges ADD CONSTRAINT nudges_kind_check CHECK (kind IN ('day_plan_ready', 'weekly_insight'));

-- +goose Down
DELETE FROM nudges WHERE kind = 'weekly_insight';
ALTER TABLE nudges DROP CONSTRAINT nudges_kind_check;
ALTER TABLE nudges ADD CONSTRAINT nudges_kind_check CHECK (kind IN ('day_plan_ready'));
