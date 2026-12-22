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

// 0064 drops the Check-in and Commitment tables with data in them, deletes the
// reminder Nudges and narrows the kind CHECK; its Down brings the tables back empty.
func TestDropCheckinsMigrationUpAndDown(t *testing.T) {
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
	if _, err := provider.UpTo(ctx, 63); err != nil {
		t.Fatalf("migrate to 63: %v", err)
	}

	exec := func(q string, args ...any) {
		t.Helper()
		if _, err := sqlDB.ExecContext(ctx, q, args...); err != nil {
			t.Fatalf("%s: %v", q, err)
		}
	}
	var home, user, resident, chore, task, checkin string
	scan := func(dst *string, q string, args ...any) {
		t.Helper()
		if err := sqlDB.QueryRowContext(ctx, q, args...).Scan(dst); err != nil {
			t.Fatalf("%s: %v", q, err)
		}
	}
	scan(&home, `INSERT INTO homes (timezone, allocation_time, created_at, updated_at) VALUES ('UTC', '07:00', now(), now()) RETURNING id`)
	scan(&user, `INSERT INTO users (cognito_sub, email, created_at, updated_at) VALUES ('s', 'a@example.com', now(), now()) RETURNING id`)
	scan(&resident, `INSERT INTO residents (home_id, user_id, created_at) VALUES ($1, $2, now()) RETURNING id`, home, user)
	scan(&chore, `INSERT INTO chores (home_id, name, category, base_effort, importance, people, builds_up, created_at, updated_at)
		VALUES ($1, 'Sweep', 'cleaning', 2, 'normal', 1, false, now(), now()) RETURNING id`, home)
	scan(&task, `INSERT INTO tasks (chore_id, status, window_start, window_end, current_effort, created_at)
		VALUES ($1, 'open', '2026-03-02', '2026-03-02', 2, now()) RETURNING id`, chore)
	scan(&checkin, `INSERT INTO checkins (resident_id, checkin_date, level, created_at, updated_at)
		VALUES ($1, '2026-03-02', 'low', now(), now()) RETURNING id`, resident)
	exec(`INSERT INTO checkin_demand_restrictions (checkin_id, demand) VALUES ($1, 'heavy_lifting')`, checkin)
	exec(`INSERT INTO task_residents (task_id, resident_id, committed_on, committed_at) VALUES ($1, $2, '2026-03-02', now())`, task, resident)
	for _, kind := range []string{"checkin_reminder", "day_plan_ready"} {
		exec(`INSERT INTO nudges (resident_id, kind, local_date, sent_at) VALUES ($1, $2, '2026-03-02', now())`, resident, kind)
	}

	if _, err := provider.UpTo(ctx, 64); err != nil {
		t.Fatalf("migrate to 64: %v", err)
	}
	exists := func(table string) bool {
		t.Helper()
		var reg *string
		scan := sqlDB.QueryRowContext(ctx, `SELECT to_regclass($1)::text`, table)
		if err := scan.Scan(&reg); err != nil {
			t.Fatal(err)
		}
		return reg != nil
	}
	tables := []string{"checkins", "checkin_demand_restrictions", "task_residents"}
	for _, table := range tables {
		if exists(table) {
			t.Errorf("%s still exists after Up", table)
		}
	}
	var kinds string
	scan(&kinds, `SELECT string_agg(kind, ',') FROM nudges`)
	if kinds != "day_plan_ready" {
		t.Errorf("nudge kinds after Up = %q, want day_plan_ready", kinds)
	}
	if _, err := sqlDB.ExecContext(ctx, `INSERT INTO nudges (resident_id, kind, local_date, sent_at) VALUES ($1, 'checkin_reminder', '2026-03-03', now())`, resident); err == nil {
		t.Error("a checkin_reminder nudge inserted after Up, want the CHECK to refuse it")
	}

	if _, err := provider.DownTo(ctx, 63); err != nil {
		t.Fatalf("migrate down to 63: %v", err)
	}
	for _, table := range tables {
		if !exists(table) {
			t.Errorf("%s missing after Down", table)
			continue
		}
		var n int
		scan := sqlDB.QueryRowContext(ctx, `SELECT count(*) FROM `+table)
		if err := scan.Scan(&n); err != nil || n != 0 {
			t.Errorf("%s has %d rows after Down (err %v), want empty", table, n, err)
		}
	}
	exec(`INSERT INTO nudges (resident_id, kind, local_date, sent_at) VALUES ($1, 'checkin_reminder', '2026-03-04', now())`, resident)
}
