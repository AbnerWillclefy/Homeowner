package db_test

import (
	"context"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/jackc/pgx/v5/stdlib"
	"github.com/pressly/goose/v3"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/apitest"
	"github.com/AbnerWillclefy/Homeowner/backend/migrations"
)

// 0062 gives each item the kind of its earliest matched line and clears the
// quantity of a list edit whose unit does not fit that kind, keeping removed.
func TestFinancePantryAmountsMigrationBackfillsKindsAndClearsStaleEdits(t *testing.T) {
	t.Parallel()
	url := apitest.NewEmptyDatabase(t)
	ctx := context.Background()
	cfg, err := pgxpool.ParseConfig(url)
	if err != nil {
		t.Fatal(err)
	}
	sqlDB := stdlib.OpenDB(*cfg.ConnConfig)
	defer sqlDB.Close()
	provider, err := goose.NewProvider(goose.DialectPostgres, sqlDB, migrations.FS)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := provider.UpTo(ctx, 61); err != nil {
		t.Fatalf("migrate to 61: %v", err)
	}
	// Each item has two lines on two receipts, a month apart; every item has a
	// list edit of 3 units, and "removed" one marked removed.
	// weight: KG then UN. count: UN then PCT. never: no purchase.
	// removed: UN then " kg ". padded: " kg " then KG.
	if _, err := sqlDB.ExecContext(ctx, `
		INSERT INTO users (id, cognito_sub, email, created_at, updated_at)
			VALUES ('00000000-0000-4000-8000-0000000000a1', 's', 's@example.com', now(), now());
		INSERT INTO finance_pantry_items (id, user_id, name, created_at, updated_at)
		SELECT ('00000000-0000-4000-8000-00000000010' || n)::uuid, '00000000-0000-4000-8000-0000000000a1', name, now(), now()
		FROM (VALUES (1, 'weight'), (2, 'count'), (3, 'never'), (4, 'removed'), (5, 'padded')) v (n, name);
		INSERT INTO finance_pantry_receipts (id, user_id, store_name, issued_on, total_cents, read_by, created_at) VALUES
			('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a1', 'S', '2026-10-01', 1, 'photo', now()),
			('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000a1', 'S', '2026-11-01', 1, 'photo', now());
		INSERT INTO finance_pantry_receipt_lines (user_id, receipt_id, line_no, description, quantity_milli, unit, unit_price_cents, total_cents, line_key, item_id) VALUES
			('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000b1', 1, 'a', 1000, 'KG', 1, 1, 'A', '00000000-0000-4000-8000-000000000101'),
			('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000b2', 1, 'a', 2000, 'UN', 1, 1, 'A', '00000000-0000-4000-8000-000000000101'),
			('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000b1', 2, 'b', 1000, 'UN', 1, 1, 'B', '00000000-0000-4000-8000-000000000102'),
			('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000b2', 2, 'b', 1000, 'PCT', 1, 1, 'B', '00000000-0000-4000-8000-000000000102'),
			('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000b1', 3, 'd', 1000, 'UN', 1, 1, 'D', '00000000-0000-4000-8000-000000000104'),
			('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000b2', 3, 'd', 1000, ' kg ', 1, 1, 'D', '00000000-0000-4000-8000-000000000104'),
			('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000b1', 4, 'e', 1000, ' kg ', 1, 1, 'E', '00000000-0000-4000-8000-000000000105'),
			('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000b2', 4, 'e', 1000, 'KG', 1, 1, 'E', '00000000-0000-4000-8000-000000000105');
		INSERT INTO finance_pantry_list_edits (user_id, item_id, quantity_milli, removed, updated_at)
		SELECT '00000000-0000-4000-8000-0000000000a1', ('00000000-0000-4000-8000-00000000010' || n)::uuid, 3000, n = 4, now()
		FROM generate_series(1, 5) n`); err != nil {
		t.Fatal(err)
	}
	if _, err := provider.UpTo(ctx, 62); err != nil {
		t.Fatalf("migrate to 62: %v", err)
	}

	kinds := map[string]*string{}
	rows, err := sqlDB.QueryContext(ctx, `SELECT name, unit_kind FROM finance_pantry_items`)
	if err != nil {
		t.Fatal(err)
	}
	for rows.Next() {
		var name string
		var kind *string
		if err := rows.Scan(&name, &kind); err != nil {
			t.Fatal(err)
		}
		kinds[name] = kind
	}
	rows.Close()
	for name, want := range map[string]string{"weight": "weight", "count": "count", "never": "NULL", "removed": "count", "padded": "weight"} {
		if got := deref(kinds[name]); got != want {
			t.Errorf("kind of %s = %q, want %q", name, got, want)
		}
	}

	type edit struct {
		qty     *int64
		removed bool
	}
	edits := map[string]edit{}
	erows, err := sqlDB.QueryContext(ctx, `SELECT i.name, e.quantity_milli, e.removed FROM finance_pantry_list_edits e JOIN finance_pantry_items i ON i.id = e.item_id`)
	if err != nil {
		t.Fatal(err)
	}
	for erows.Next() {
		var name string
		var e edit
		if err := erows.Scan(&name, &e.qty, &e.removed); err != nil {
			t.Fatal(err)
		}
		edits[name] = e
	}
	erows.Close()
	// weight: latest unit UN does not fit weight, cleared. count: latest PCT fits count, kept.
	// never: no purchase, kept. removed: latest KG does not fit count, cleared and still removed.
	// padded: latest KG fits weight, kept.
	for name, want := range map[string]edit{
		"weight":  {nil, false},
		"count":   {ptr64(3000), false},
		"never":   {ptr64(3000), false},
		"removed": {nil, true},
		"padded":  {ptr64(3000), false},
	} {
		got := edits[name]
		if (got.qty == nil) != (want.qty == nil) || (got.qty != nil && *got.qty != *want.qty) || got.removed != want.removed {
			t.Errorf("edit of %s = %v %v, want %v %v", name, derefI(got.qty), got.removed, derefI(want.qty), want.removed)
		}
	}

	if _, err := provider.DownTo(ctx, 61); err != nil {
		t.Fatalf("migrate down to 61: %v", err)
	}
}

func ptr64(v int64) *int64 { return &v }

func derefI(p *int64) any {
	if p == nil {
		return "null"
	}
	return *p
}
