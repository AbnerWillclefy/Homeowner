-- Pantry amounts (#1024): each item has a unit kind (weight or count), each
-- receipt line can carry the User's corrected amount, and each product can
-- remember the grams of one unit. Expand only: five nullable columns, nothing
-- reads them on a row that has none.
--
-- Two statements rewrite existing rows. The backfill gives every item bought
-- before this the kind of its earliest matched line (KG is weight, anything
-- else count: the same rule as pantry.KindOf). The cleanup clears the quantity
-- of a list edit made in a unit that does not fit the backfilled kind, because
-- that quantity would now read in the wrong unit; it keeps `removed`. Down drops
-- the columns and does not restore the cleared quantities.

-- +goose Up
ALTER TABLE finance_pantry_items
    ADD COLUMN unit_kind text NULL CHECK (unit_kind IN ('weight', 'count'));

ALTER TABLE finance_pantry_line_matches
    ADD COLUMN grams_per_unit bigint NULL CHECK (grams_per_unit > 0);

ALTER TABLE finance_pantry_receipt_lines
    ADD COLUMN amount_milli bigint NULL CHECK (amount_milli > 0),
    ADD COLUMN amount_kind  text   NULL CHECK (amount_kind IN ('weight', 'count')),
    ADD CHECK ((amount_milli IS NULL) = (amount_kind IS NULL));

UPDATE finance_pantry_items i SET unit_kind = k.kind
FROM (
    SELECT DISTINCT ON (l.item_id) l.item_id,
           CASE WHEN upper(btrim(l.unit)) = 'KG' THEN 'weight' ELSE 'count' END AS kind
    FROM finance_pantry_receipt_lines l JOIN finance_pantry_receipts rc ON rc.id = l.receipt_id
    WHERE l.item_id IS NOT NULL
    ORDER BY l.item_id, rc.issued_on, rc.id, l.line_no
) k
WHERE i.id = k.item_id;

UPDATE finance_pantry_list_edits e SET quantity_milli = NULL
FROM (
    SELECT DISTINCT ON (l.item_id) l.item_id,
           CASE WHEN upper(btrim(l.unit)) = 'KG' THEN 'weight' ELSE 'count' END AS kind
    FROM finance_pantry_receipt_lines l JOIN finance_pantry_receipts rc ON rc.id = l.receipt_id
    WHERE l.item_id IS NOT NULL
    ORDER BY l.item_id, rc.issued_on DESC, rc.id, l.line_no
) latest
JOIN finance_pantry_items i ON i.id = latest.item_id
WHERE e.item_id = latest.item_id AND e.quantity_milli IS NOT NULL AND latest.kind <> i.unit_kind;

-- +goose Down
ALTER TABLE finance_pantry_receipt_lines DROP COLUMN amount_milli, DROP COLUMN amount_kind;
ALTER TABLE finance_pantry_line_matches DROP COLUMN grams_per_unit;
ALTER TABLE finance_pantry_items DROP COLUMN unit_kind;
