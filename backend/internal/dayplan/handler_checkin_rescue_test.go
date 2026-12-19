package dayplan_test

import (
	"testing"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/apitest"
)

// overdue opens the Tasks and moves the Chore's Task 11 days past its window,
// which puts it in the rescue queue on Monday 2 March.
// the rescue queue on Monday 2 March.
func overdue(t *testing.T, app *apitest.App, me *apitest.Client, name string) {
	t.Helper()
	apitest.Pool(t, me) // opens the Tasks
	if _, err := app.DB.Exec(t.Context(), `UPDATE tasks SET window_start = '2026-02-10', window_end = '2026-02-19'
		WHERE chore_id IN (SELECT id FROM chores WHERE name = $1)`, name); err != nil {
		t.Fatal(err)
	}
}

func TestACheckInKeepsARescueTaskWaitingAndLetsItBeTaken(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	me := apitest.HomeWithResident(t, app, "a@example.com")
	// Tuesday is the best day, so the Task waits for it.
	apitest.SetBaseline(t, me, map[string]any{"monday": 3, "tuesday": 5})
	app.Clock.Set(apitest.MondayAt(6))
	apitest.CreateChore(t, me, apitest.Chore("Old", 30, 2, "normal", []string{}))
	apitest.CreateChore(t, me, apitest.Chore("Small", 7, 2, "normal", []string{}))
	overdue(t, app, me, "Old")
	app.Clock.Set(apitest.MondayAt(7))
	app.RunAllocation(t)
	r := apitest.DayPlan(t, me)
	if reasonOf(apitest.TaskList(t, r.Body["pool"]), "Old") != "awaiting_rescue" {
		t.Fatalf("setup: %s", r.Raw)
	}

	apitest.CheckIn(t, me, "normal")
	r = apitest.DayPlan(t, me)
	if reasonOf(apitest.TaskList(t, r.Body["pool"]), "Old") != "awaiting_rescue" {
		t.Fatalf("after the Check-in: %s", r.Raw)
	}
	if got := names(apitest.TaskList(t, r.Body["mine"])); len(got) != 1 || got[0] != "Small" {
		t.Fatalf("mine = %v, the re-plan must not place the rescue Task", got)
	}

	id := reasonedID(apitest.TaskList(t, r.Body["pool"]), "Old")
	r = apitest.MustAct(t, me, "take", id)
	if reasonOf(apitest.TaskList(t, r.Body["mine"]), "Old") != "taken" {
		t.Fatalf("take: %s", r.Raw)
	}
}

func TestACheckInKeepsTheRescueTaskAloneOnTheRescueDay(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	me := apitest.HomeWithResident(t, app, "a@example.com")
	apitest.SetBaseline(t, me, map[string]any{"monday": 5})
	app.Clock.Set(apitest.MondayAt(6))
	apitest.CreateChore(t, me, apitest.Chore("Old", 30, 5, "normal", []string{}))
	apitest.CreateChore(t, me, apitest.Chore("Small", 7, 2, "normal", []string{}))
	overdue(t, app, me, "Old")
	app.Clock.Set(apitest.MondayAt(7))
	app.RunAllocation(t)
	r := apitest.DayPlan(t, me)
	if got := names(apitest.TaskList(t, r.Body["mine"])); len(got) != 1 || got[0] != "Old" {
		t.Fatalf("setup: %s", r.Raw)
	}

	apitest.CheckIn(t, me, "normal")
	r = apitest.DayPlan(t, me)
	if got := names(apitest.TaskList(t, r.Body["mine"])); len(got) != 1 || got[0] != "Old" {
		t.Fatalf("mine = %v, want the rescue Task alone: %s", got, r.Raw)
	}
}

func reasonedID(tasks []map[string]any, name string) string {
	for _, tk := range tasks {
		if tk["choreName"] == name {
			return tk["id"].(string)
		}
	}
	return ""
}
