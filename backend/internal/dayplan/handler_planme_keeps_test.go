package dayplan_test

import (
	"context"
	"testing"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/apitest"
)

func runCount(t *testing.T, app *apitest.App) int {
	t.Helper()
	var n int
	if err := app.DB.QueryRow(context.Background(), `SELECT count(*) FROM allocation_runs`).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func effortSum(tasks []map[string]any) (sum float64) {
	for _, tk := range tasks {
		sum += tk["currentEffort"].(float64)
	}
	return sum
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
