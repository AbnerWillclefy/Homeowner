-- A Completion links straight to its Home, so the history reads one Home's
-- Completions by an index on (home_id, completed_at) without joining through
-- tasks and chores. Expand only: the column is nullable because the running
-- code does not write it yet, and the backfill fills every existing row.
-- Old code still live while this runs inserts rows with no home_id; they stay
-- out of the history until #978 re-runs the backfill, sets NOT NULL and
-- contracts.

-- +goose Up
ALTER TABLE completions ADD COLUMN home_id uuid REFERENCES homes (id) ON DELETE CASCADE;

UPDATE completions k SET home_id = c.home_id
FROM tasks t JOIN chores c ON c.id = t.chore_id
WHERE t.id = k.task_id AND k.home_id IS NULL;

CREATE INDEX completions_home_id_completed_at_idx ON completions (home_id, completed_at DESC, id DESC);

-- +goose Down
DROP INDEX completions_home_id_completed_at_idx;
ALTER TABLE completions DROP COLUMN home_id;
