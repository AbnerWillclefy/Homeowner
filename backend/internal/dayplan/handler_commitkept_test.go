package dayplan_test

import (
	"slices"
	"testing"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/apitest"
)

// A Commitment (made by an old PWA build) no longer protects a row from a
// re-plan (#1186): the Task is replaced like any Proposed one.

func TestACommitmentNoLongerProtectsATaskFromAReplan(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	me := apitest.HomeWithResident(t, app, "a@example.com")
	apitest.SetBaseline(t, me, map[string]any{"monday": 4})
	app.Clock.Set(apitest.MondayAt(6))
	apitest.CreateChore(t, me, apitest.Chore("Dishes", 7, 2, "essential", []string{}))
	apitest.CreateChore(t, me, apitest.Chore("Mop", 7, 2, "nice_to_have", []string{}))
	app.Clock.Set(apitest.MondayAt(7))
	app.RunAllocation(t)
	mop := apitest.IDOf(t, apitest.MineOf(t, me), "Mop")
	apitest.MustAct(t, me, "accept", mop)

	apitest.SetBaseline(t, me, map[string]any{"monday": 2})
	apitest.CheckIn(t, me, "normal")
	r := apitest.DayPlan(t, me)
	if got := names(apitest.TaskList(t, r.Body["mine"])); !slices.Equal(got, []string{"Dishes"}) {
		t.Fatalf("mine = %v, want only Dishes: %s", got, r.Raw)
	}
	if reasonOf(apitest.TaskList(t, r.Body["pool"]), "Mop") != "no_energy_left" {
		t.Fatalf("pool = %s", r.Raw)
	}
	if got := apitest.Count(t, app, `SELECT count(*) FROM task_residents WHERE task_id = $1`, mop); got != 0 {
		t.Fatalf("Commitments left on the dropped Mop = %d, want 0 (an undone one breaks the Streak)", got)
	}
}

// A Proposed Task the Resident completed stays in the run, and its Effort
// comes off what a re-plan may hand out.
func TestARightAwayPlanKeepsACompletedTaskAndChargesItsEffort(t *testing.T) {
	t.Parallel()
	app, me := planned(t, 4, apitest.Chore("Dishes", 7, 2, "essential", []string{}),
		apitest.Chore("Mop", 7, 2, "normal", []string{}), apitest.Chore("Dust", 7, 2, "nice_to_have", []string{}))
	allocate(app, t)
	mine := apitest.MineOf(t, me)
	apitest.MustAct(t, me, "complete", mine[0]["id"].(string))

	r := planMe(t, me)
	got := apitest.TaskList(t, r.Body["mine"])
	if len(got) != 1 || reasonOf(apitest.TaskList(t, r.Body["pool"]), "Dust") != "no_energy_left" {
		t.Fatalf("mine = %s, want one more Task and Dust left out: the done one cost 2 of the Energy 4", r.Raw)
	}
	if n := apitest.Count(t, app, `SELECT count(*) FROM day_plan_assignments WHERE task_id = $1`, mine[0]["id"].(string)); n != 1 {
		t.Fatalf("done Task rows = %d, want it kept", n)
	}
}

// A taken Task is the Resident's own choice: a re-plan keeps it and what it
// costs comes off the Energy it may hand out.
func TestARightAwayPlanKeepsATakenTaskAndPlansOnlyTheEnergyLeft(t *testing.T) {
	t.Parallel()
	app, me := planned(t, 4, apitest.Chore("Dishes", 7, 2, "essential", []string{}),
		apitest.Chore("Mop", 7, 2, "normal", []string{}), apitest.Chore("Dust", 7, 2, "nice_to_have", []string{}))
	allocate(app, t) // Dishes and Mop fit 4; Dust waits
	apitest.MustAct(t, me, "refuse", apitest.IDOf(t, apitest.MineOf(t, me), "Mop"))
	apitest.MustAct(t, me, "take", apitest.IDOf(t, apitest.TaskList(t, apitest.DayPlan(t, me).Body["pool"]), "Dust"))

	r := planMe(t, me)
	got := apitest.TaskList(t, r.Body["mine"])
	if reasonOf(got, "Dust") != "taken" || effortSum(got) > 4 || len(got) != 2 {
		t.Fatalf("mine = %s, want the taken Dust plus what fits in the rest of the 4", r.Raw)
	}
}

func TestYesterdaysCommitmentIsNotCommittedToday(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	me := apitest.HomeWithResident(t, app, "a@example.com")
	apitest.SetBaseline(t, me, map[string]any{"monday": 2, "tuesday": 2})
	app.Clock.Set(apitest.MondayAt(6))
	apitest.CreateChore(t, me, apitest.Chore("Dishes", 7, 2, "normal", []string{}))
	app.Clock.Set(apitest.MondayAt(7))
	app.RunAllocation(t)
	id := apitest.MineOf(t, me)[0]["id"].(string)
	apitest.MustAct(t, me, "accept", id)

	app.Clock.Set(apitest.MondayAt(7).AddDate(0, 0, 1)) // undone: the Task is back in the pool
	if got := apitest.DayPlan(t, me).Body["pool"]; len(apitest.TaskList(t, got)) != 1 {
		t.Fatalf("yesterday's Task is not in the pool: %s", apitest.DayPlan(t, me).Raw)
	}
	app.RunAllocation(t)
	mine := apitest.MineOf(t, me)
	if len(mine) != 1 || mine[0]["committed"] != false {
		t.Fatalf("today: %s", apitest.DayPlan(t, me).Raw)
	}
	if got := apitest.Count(t, app, `SELECT count(*) FROM task_residents WHERE task_id = $1 AND committed_on = '2026-03-02'`, id); got != 1 {
		t.Fatalf("yesterday's Commitment rows = %d, want it kept as history", got)
	}
}
