-- The bill Pluggy says a card charge is in (creditCardMetadata.billId, #986).
-- It matches finance_card_bills.provider_id; there is no foreign key because the
-- bill can arrive after the charge, and no index because the join goes through
-- the bills' unique (source_id, provider_id). Expand only: nothing reads it yet
-- on a row that has none.

-- +goose Up
ALTER TABLE finance_transactions ADD COLUMN bill_provider_id text;

-- +goose Down
ALTER TABLE finance_transactions DROP COLUMN bill_provider_id;
