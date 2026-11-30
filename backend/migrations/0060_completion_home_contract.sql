-- Contract half of 0059 (#973): a Completion's Home link becomes mandatory and
-- the Swap table, which no code reads any more (#975), is dropped.
--
-- Deploy order matters because migrations run before the new code goes live.
-- SET NOT NULL is safe only once the code that writes home_id is live, and
-- DROP TABLE only once the code without Swap is live. In production, promote a
-- commit with both but not this one first, then promote this one.

-- +goose Up
-- Rows the old code inserted between 0059 and its code going live.
UPDATE completions k SET home_id = c.home_id
FROM tasks t JOIN chores c ON c.id = t.chore_id
WHERE t.id = k.task_id AND k.home_id IS NULL;

ALTER TABLE completions ALTER COLUMN home_id SET NOT NULL;

DROP TABLE swap_offers;

-- +goose Down
-- The dropped offers are not restored: the table comes back empty.
ALTER TABLE completions ALTER COLUMN home_id DROP NOT NULL;

CREATE TABLE swap_offers (
    id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    home_id           uuid        NOT NULL REFERENCES homes (id) ON DELETE CASCADE,
    plan_date         date        NOT NULL,
    offered_task_id   uuid        NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
    requested_task_id uuid        NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
    from_resident_id  uuid        NOT NULL REFERENCES residents (id) ON DELETE CASCADE,
    to_resident_id    uuid        NOT NULL REFERENCES residents (id) ON DELETE CASCADE,
    status            text        NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled')),
    created_at        timestamptz NOT NULL,
    answered_at       timestamptz,
    CHECK (offered_task_id <> requested_task_id),
    CHECK (from_resident_id <> to_resident_id),
    CHECK ((answered_at IS NULL) = (status = 'pending'))
);

CREATE INDEX swap_offers_home_id_plan_date_idx ON swap_offers (home_id, plan_date);

CREATE UNIQUE INDEX swap_offers_pending_pair_idx
    ON swap_offers (plan_date, offered_task_id, requested_task_id) WHERE status = 'pending';
