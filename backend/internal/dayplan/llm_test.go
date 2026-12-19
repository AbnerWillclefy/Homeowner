package dayplan_test

import (
	"context"
	"slices"
	"testing"
	"time"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/allocation"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/llmalloc"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/apitest"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/tasks"
)

// llmDailyCap is the daily cap llmHome configures for a Home.
const llmDailyCap = 3

// llmHome is A and B, each with Energy 4 on Monday, five Effort-2 Chores and a
// two-person Chore "Carry", at the 07:00 Allocation time. After planning, the
// job has the explainer ask fake. st is the State it plans from.
func llmHome(t *testing.T) (app *apitest.App, a *apitest.Client, fake *llmalloc.FakeClient, st allocation.State) {
	t.Helper()
	app, a, st = homeWithoutExplainer(t)
	fake = llmalloc.NewFakeClient()
	app.UseLLM(llmDailyCap, time.Second)
	app.UseExplainer(llmalloc.NewExplainer(fake), 0)
	return app, a, fake, st
}

// homeWithoutExplainer is llmHome with the explainer switched off.
func homeWithoutExplainer(t *testing.T) (app *apitest.App, a *apitest.Client, st allocation.State) {
	t.Helper()
	app = apitest.Start(t)
	a = apitest.HomeWithResident(t, app, "a@example.com")
	b := apitest.ExtraResident(t, app, a, "b@example.com")
	apitest.SetBaseline(t, a, map[string]any{"monday": 4})
	apitest.SetBaseline(t, b, map[string]any{"monday": 4})
	app.Clock.Set(apitest.MondayAt(6))
	for _, n := range []string{"One", "Two", "Three", "Four", "Five"} {
		apitest.CreateChore(t, a, apitest.Chore(n, 7, 2, "normal", []string{}))
	}
	apitest.CreateChore(t, a, apitest.TwoPersonChore("Carry", 1))
	app.Clock.Set(apitest.MondayAt(7))
	if err := tasks.NewStore(app.DB).Refresh(context.Background(), homeIDOf(t, a), app.Clock.Now()); err != nil {
		t.Fatal(err)
	}
	st = loadStateAt(t, app, homeIDOf(t, a), allocation.DateOf(apitest.MondayAt(7)))
	if len(st.Tasks) != 6 || len(st.Residents) != 2 {
		t.Fatalf("setup: %d tasks, %d residents", len(st.Tasks), len(st.Residents))
	}
	return app, a, st
}

type storedRun struct {
	allocator, outcome string
	fallback           *string
	assignments        []string // "task:resident", sorted
}

func theRun(t *testing.T, app *apitest.App) storedRun {
	t.Helper()
	ctx := context.Background()
	var r storedRun
	err := app.DB.QueryRow(ctx, `
		SELECT allocator, outcome, fallback_reason FROM allocation_runs`).Scan(&r.allocator, &r.outcome, &r.fallback)
	if err != nil {
		t.Fatal(err)
	}
	rows, err := app.DB.Query(ctx, `SELECT task_id || ':' || resident_id FROM day_plan_assignments`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	for rows.Next() {
		var s string
		if err := rows.Scan(&s); err != nil {
			t.Fatal(err)
		}
		r.assignments = append(r.assignments, s)
	}
	slices.Sort(r.assignments)
	return r
}
