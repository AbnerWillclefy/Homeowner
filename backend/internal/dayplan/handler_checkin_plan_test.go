package dayplan_test

import (
	"testing"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/apitest"
)

func startApp(t *testing.T) *apitest.App { t.Helper(); return apitest.Start(t) }

func TestACheckInBeforeThePlanDoesNotScaleTheBaselineOfAnyone(t *testing.T) {
	t.Parallel()
	app := startApp(t)
	a := apitest.HomeWithResident(t, app, "a@example.com")
	b := apitest.ExtraResident(t, app, a, "b@example.com")
	apitest.SetBaseline(t, a, map[string]any{"monday": 8})
	apitest.SetBaseline(t, b, map[string]any{"monday": 8})
	app.Clock.Set(apitest.MondayAt(6))
	apitest.CheckIn(t, a, "drained")
	app.Clock.Set(apitest.MondayAt(7))
	app.RunAllocation(t)

	for who, c := range map[string]*apitest.Client{"A": a, "B": b} {
		if got := apitest.DayPlan(t, c).Body["energy"]; got != float64(8) {
			t.Errorf("%s energy = %v, want the Baseline 8", who, got)
		}
	}
}

func TestACheckInWithNoBaselineForTheDayGivesNothingAndNoError(t *testing.T) {
	t.Parallel()
	app := startApp(t)
	me := apitest.HomeWithResident(t, app, "a@example.com")
	apitest.SetBaseline(t, me, map[string]any{"tuesday": 5}) // Monday unset
	app.Clock.Set(apitest.MondayAt(6))
	apitest.CreateChore(t, me, apitest.Chore("Dishes", 7, 1, "essential", []string{}))
	apitest.CheckIn(t, me, "energized")
	app.Clock.Set(apitest.MondayAt(7))
	app.RunAllocation(t)

	r := apitest.DayPlan(t, me)
	if r.Body["energy"] != float64(0) || len(apitest.TaskList(t, r.Body["mine"])) != 0 {
		t.Fatalf("body = %s", r.Raw)
	}
}
