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

// A Completion that existed before 0059 gets its Home from its Chore; one the
// old code inserts without a Home stays NULL (nullable until 0060).
func TestCompletionHomeMigrationBackfillsExistingCompletions(t *testing.T) {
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
	if _, err := provider.UpTo(ctx, 58); err != nil {
		t.Fatalf("migrate to 58: %v", err)
	}

	var home, completion string
	if err := sqlDB.QueryRowContext(ctx, `
		INSERT INTO homes (timezone, allocation_time, created_at, updated_at) VALUES ('UTC', '07:00', now(), now()) RETURNING id`).Scan(&home); err != nil {
		t.Fatal(err)
	}
	var chore, task string
	if err := sqlDB.QueryRowContext(ctx, `
		INSERT INTO chores (home_id, name, category, base_effort, importance, people, builds_up, created_at, updated_at)
		VALUES ($1, 'Sweep', 'cleaning', 2, 'normal', 1, false, now(), now()) RETURNING id`, home).Scan(&chore); err != nil {
		t.Fatal(err)
	}
	if err := sqlDB.QueryRowContext(ctx, `
		INSERT INTO tasks (chore_id, status, window_start, window_end, current_effort, created_at, closed_on)
		VALUES ($1, 'done', '2026-03-02', '2026-03-02', 2, now(), '2026-03-02') RETURNING id`, chore).Scan(&task); err != nil {
		t.Fatal(err)
	}
	if err := sqlDB.QueryRowContext(ctx, `
		INSERT INTO completions (task_id, completed_at, completed_on) VALUES ($1, now(), '2026-03-02') RETURNING id`, task).Scan(&completion); err != nil {
		t.Fatal(err)
	}
	if _, err := provider.UpTo(ctx, 59); err != nil {
		t.Fatalf("migrate to 59: %v", err)
	}

	var got *string
	if err := sqlDB.QueryRowContext(ctx, `SELECT home_id::text FROM completions WHERE id = $1`, completion).Scan(&got); err != nil {
		t.Fatal(err)
	}
	if deref(got) != home {
		t.Errorf("home_id = %q, want %q", deref(got), home)
	}

	// The old code still live during the deploy inserts without a Home: that must succeed.
	var task2 string
	if err := sqlDB.QueryRowContext(ctx, `
		INSERT INTO tasks (chore_id, status, window_start, window_end, current_effort, created_at, closed_on)
		VALUES ($1, 'done', '2026-03-03', '2026-03-03', 2, now(), '2026-03-03') RETURNING id`, chore).Scan(&task2); err != nil {
		t.Fatal(err)
	}
	var late *string
	if err := sqlDB.QueryRowContext(ctx, `
		INSERT INTO completions (task_id, completed_at, completed_on) VALUES ($1, now(), '2026-03-03') RETURNING home_id::text`, task2).Scan(&late); err != nil {
		t.Fatalf("insert without home_id after 0059: %v", err)
	}
	if late != nil {
		t.Errorf("home_id of a row inserted without one = %q, want NULL", *late)
	}
}

// 0060 fills a Completion the old code inserted without a Home, makes the
// column NOT NULL and drops swap_offers.
func TestCompletionHomeContractFillsSetsNotNullAndDropsSwapOffers(t *testing.T) {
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
	if _, err := provider.UpTo(ctx, 59); err != nil {
		t.Fatalf("migrate to 59: %v", err)
	}

	var home, chore, task, completion string
	if err := sqlDB.QueryRowContext(ctx, `
		INSERT INTO homes (timezone, allocation_time, created_at, updated_at) VALUES ('UTC', '07:00', now(), now()) RETURNING id`).Scan(&home); err != nil {
		t.Fatal(err)
	}
	if err := sqlDB.QueryRowContext(ctx, `
		INSERT INTO chores (home_id, name, category, base_effort, importance, people, builds_up, created_at, updated_at)
		VALUES ($1, 'Sweep', 'cleaning', 2, 'normal', 1, false, now(), now()) RETURNING id`, home).Scan(&chore); err != nil {
		t.Fatal(err)
	}
	if err := sqlDB.QueryRowContext(ctx, `
		INSERT INTO tasks (chore_id, status, window_start, window_end, current_effort, created_at, closed_on)
		VALUES ($1, 'done', '2026-03-02', '2026-03-02', 2, now(), '2026-03-02') RETURNING id`, chore).Scan(&task); err != nil {
		t.Fatal(err)
	}
	// Inserted without a Home, as the old code does while 0059 is live.
	if err := sqlDB.QueryRowContext(ctx, `
		INSERT INTO completions (task_id, completed_at, completed_on) VALUES ($1, now(), '2026-03-02') RETURNING id`, task).Scan(&completion); err != nil {
		t.Fatal(err)
	}
	if _, err := provider.UpTo(ctx, 60); err != nil {
		t.Fatalf("migrate to 60: %v", err)
	}

	var got *string
	if err := sqlDB.QueryRowContext(ctx, `SELECT home_id::text FROM completions WHERE id = $1`, completion).Scan(&got); err != nil {
		t.Fatal(err)
	}
	if deref(got) != home {
		t.Errorf("home_id = %q, want %q", deref(got), home)
	}
	var nullable string
	if err := sqlDB.QueryRowContext(ctx, `SELECT is_nullable FROM information_schema.columns WHERE table_name = 'completions' AND column_name = 'home_id'`).Scan(&nullable); err != nil {
		t.Fatal(err)
	}
	if nullable != "NO" {
		t.Errorf("completions.home_id is_nullable = %q, want NO", nullable)
	}
	var swap *string
	if err := sqlDB.QueryRowContext(ctx, `SELECT to_regclass('swap_offers')::text`).Scan(&swap); err != nil {
		t.Fatal(err)
	}
	if swap != nil {
		t.Errorf("swap_offers still exists: %q", *swap)
	}
}
