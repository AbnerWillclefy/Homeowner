-- The weekly insight (ADR 0041, #1159): one short reading of a Resident's past
-- week with one recommendation, written by the model every Monday. Expand
-- only: one new table, and a CHECK that is widened (every row the old one
-- allowed still passes).
--
-- The row is the claim: the Allocation job inserts it before it asks the model,
-- so a Resident gets at most one call per week, however many ticks run. Null
-- texts mean a failed attempt, which reads skip and nothing retries. week_start
-- is the Home-local Monday of the week that was read.
--
-- Rows go with the Resident (ON DELETE CASCADE). Leaving a Home deletes the
-- residents row, so the history goes with it; that is intended: the text was
-- written for that Resident in that Home.
--
-- An insight row in llm_call_events holds ids, numbers, outcome and cost only,
-- never the prompt or the text.

-- +goose Up
CREATE TABLE weekly_insights (
    resident_id       uuid        NOT NULL REFERENCES residents (id) ON DELETE CASCADE,
    home_id           uuid        NOT NULL REFERENCES homes (id) ON DELETE CASCADE,
    week_start        date        NOT NULL CHECK (extract(isodow FROM week_start) = 1),
    summary_en        text        NULL,
    summary_pt        text        NULL,
    recommendation_en text        NULL,
    recommendation_pt text        NULL,
    created_at        timestamptz NOT NULL,
    dismissed_at      timestamptz NULL,
    PRIMARY KEY (resident_id, week_start),
    -- A half-written row cannot exist: the four texts are all null or all set.
    CHECK ((summary_en IS NULL) = (summary_pt IS NULL)
       AND (summary_en IS NULL) = (recommendation_en IS NULL)
       AND (summary_en IS NULL) = (recommendation_pt IS NULL))
);

ALTER TABLE llm_call_events DROP CONSTRAINT llm_call_events_service_check;
ALTER TABLE llm_call_events ADD CONSTRAINT llm_call_events_service_check
    CHECK (service IN ('allocator', 'explainer', 'categorizer', 'voice', 'receipt', 'chat', 'insight'));

-- +goose Down
DELETE FROM llm_call_events WHERE service = 'insight';
ALTER TABLE llm_call_events DROP CONSTRAINT llm_call_events_service_check;
ALTER TABLE llm_call_events ADD CONSTRAINT llm_call_events_service_check
    CHECK (service IN ('allocator', 'explainer', 'categorizer', 'voice', 'receipt', 'chat'));
DROP TABLE weekly_insights;
