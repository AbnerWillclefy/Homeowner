package dayplan_test

import (
	"testing"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/apitest"
)

// overdue opens the Tasks and moves the Chore's Task 11 days past its window,
// which puts it in the rescue queue on Monday 2 March.
func overdue(t *testing.T, app *apitest.App, me *apitest.Client, name string) {
	t.Helper()
	apitest.Pool(t, me) // opens the Tasks
	if _, err := app.DB.Exec(t.Context(), `UPDATE tasks SET window_start = '2026-02-10', window_end = '2026-02-19'
		WHERE chore_id IN (SELECT id FROM chores WHERE name = $1)`, name); err != nil {
		t.Fatal(err)
	}
}

func TestARightAwayPlanKeepsARescueTaskWaitingAndLetsItBeTaken(t *testing.T) {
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

	planMe(t, me)
	r = apitest.DayPlan(t, me)
	if reasonOf(apitest.TaskList(t, r.Body["pool"]), "Old") != "awaiting_rescue" {
		t.Fatalf("after the re-plan: %s", r.Raw)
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

func TestARightAwayPlanKeepsTheRescueTaskAloneOnTheRescueDay(t *testing.T) {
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

	planMe(t, me)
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

func TestARightAwayPlanKeepsTheMorningPoolReasonOfARescueQueueTask(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	me := apitest.HomeWithResident(t, app, "a@example.com")
	apitest.SetBaseline(t, me, map[string]any{"monday": 5})
	app.Clock.Set(apitest.MondayAt(6))
	apitest.CreateChore(t, me, apitest.TwoPersonChore("Carry", 2)) // nobody to pair with, so no rescue day
	overdue(t, app, me, "Carry")
	app.Clock.Set(apitest.MondayAt(7))
	app.RunAllocation(t)
	if r := apitest.DayPlan(t, me); reasonOf(apitest.TaskList(t, r.Body["pool"]), "Carry") != "two_person_deferred" {
		t.Fatalf("setup: %s", r.Raw)
	}

	planMe(t, me)
	if r := apitest.DayPlan(t, me); reasonOf(apitest.TaskList(t, r.Body["pool"]), "Carry") != "two_person_deferred" {
		t.Fatalf("after the re-plan: %s", r.Raw)
	}
}

// A re-plan no longer releases a two-person rescue Task for lack of Energy: the
// rescue day stays the Task alone.
func TestAReplanKeepsATwoPersonRescueTaskWhateverTheEnergy(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	a := apitest.HomeWithResident(t, app, "a@example.com")
	b := apitest.ExtraResident(t, app, a, "b@example.com")
	apitest.SetBaseline(t, a, map[string]any{"monday": 6})
	apitest.SetBaseline(t, b, map[string]any{"monday": 6})
	app.Clock.Set(apitest.MondayAt(6))
	apitest.CreateChore(t, a, apitest.TwoPersonChore("Carry", 5))
	apitest.CreateChore(t, a, apitest.Chore("Small", 7, 2, "normal", []string{}))
	overdue(t, app, a, "Carry")
	app.Clock.Set(apitest.MondayAt(7))
	app.RunAllocation(t)
	if r := apitest.DayPlan(t, a); reasonOf(apitest.TaskList(t, r.Body["mine"]), "Carry") != "rescue_day" {
		t.Fatalf("setup: %s", r.Raw)
	}

	apitest.SetBaseline(t, a, map[string]any{"monday": 3}) // 3 Energy cannot carry Effort 5
	planMe(t, a)
	r := apitest.DayPlan(t, a)
	if got := names(apitest.TaskList(t, r.Body["mine"])); len(got) != 1 || got[0] != "Carry" {
		t.Fatalf("mine = %v, want Carry alone: %s", got, r.Raw)
	}
}

func TestARefusedRescueTaskIsSaidToBeARescue(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	me := apitest.HomeWithResident(t, app, "a@example.com")
	apitest.SetBaseline(t, me, map[string]any{"monday": 5})
	app.Clock.Set(apitest.MondayAt(6))
	apitest.CreateChore(t, me, apitest.Chore("Old", 30, 5, "normal", []string{}))
	overdue(t, app, me, "Old")
	app.Clock.Set(apitest.MondayAt(7))
	app.RunAllocation(t)

	r := apitest.MustAct(t, me, "refuse", apitest.MineOf(t, me)[0]["id"].(string))
	if r.Body["refused"] != "rescue" {
		t.Fatalf("refused = %v, want rescue: %s", r.Body["refused"], r.Raw)
	}
	planMe(t, me)
	if got := apitest.DayPlan(t, me).Body["refused"]; got != "rescue" {
		t.Fatalf("after a re-plan, refused = %v", got)
	}
}
